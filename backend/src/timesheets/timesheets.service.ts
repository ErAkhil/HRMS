import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { isDayKey, toDate, toKey, type DayKey } from '../leave/leave-dates';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { TimesheetWeekService } from './timesheet-week.service';
import { MAX_DAY_MINUTES, mondayOf, rowsToEntries, weekDays, weekEntriesProblem } from './timesheets.logic';
import type { SaveWeekDto } from './dto/week.dto';
import type { CreateEntryDto, UpdateEntryDto } from './dto/entry.dto';

function dayOrThrow(value: string): DayKey {
  if (!isDayKey(value)) throw new BadRequestException(`${value} is not a valid date`);
  return value;
}

@Injectable()
export class TimesheetsService {
  constructor(private readonly prisma: PrismaService, private readonly weeks: TimesheetWeekService) {}

  async myWeek(user: JwtPayload, week?: string) {
    const employeeId = this.weeks.employeeOf(user);
    const today = await this.weeks.today(user.orgId);
    return this.weeks.view(employeeId, mondayOf(week ? dayOrThrow(week) : today), today);
  }

  /** What the grid can log against: the org's open projects and the person's own tasks. */
  async options(user: JwtPayload) {
    const employeeId = this.weeks.employeeOf(user);
    const [projects, tasks] = await Promise.all([
      this.prisma.project.findMany({
        where: { orgId: user.orgId, status: { in: ['ACTIVE', 'ON_HOLD'] } },
        select: { id: true, name: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.task.findMany({
        where: { orgId: user.orgId, assigneeId: employeeId, status: { not: 'DONE' } },
        select: { id: true, title: true, projectId: true },
        orderBy: [{ title: 'asc' }, { id: 'asc' }],
      }),
    ]);
    return { projects, tasks };
  }

  /** Replaces the whole week with the grid's rows in one transaction. */
  async saveWeek(user: JwtPayload, dto: SaveWeekDto) {
    const employeeId = this.weeks.employeeOf(user);
    const [today, employment] = await Promise.all([this.weeks.today(user.orgId), this.weeks.employment(user.orgId, employeeId)]);
    const monday = mondayOf(dayOrThrow(dto.week));
    const entries = rowsToEntries(dto.rows, weekDays(monday));
    const problem = weekEntriesProblem(entries, monday, today, employment);
    if (problem) throw new BadRequestException(problem);
    const taskProject = await this.weeks.checkRefs(user.orgId, employeeId, entries, monday);

    const exists = await this.prisma.timesheet.findUnique({
      where: { employeeId_weekStart: { employeeId, weekStart: toDate(monday) } },
      select: { id: true },
    });
    if (exists || entries.length) {
      await this.prisma.$transaction(async (tx) => {
        const timesheetId = await this.weeks.openForEdit(tx, user.orgId, employeeId, monday);
        await tx.timesheetEntry.deleteMany({ where: { timesheetId } });
        if (entries.length) {
          await tx.timesheetEntry.createMany({
            data: entries.map((e) => ({
              ...e,
              timesheetId,
              date: toDate(e.date),
              projectId: e.projectId ?? (e.taskId ? taskProject.get(e.taskId) ?? null : null),
            })),
          });
        }
      });
    }
    return this.weeks.view(employeeId, monday, today);
  }

  async addEntry(user: JwtPayload, dto: CreateEntryDto) {
    const employeeId = this.weeks.employeeOf(user);
    const [today, employment] = await Promise.all([this.weeks.today(user.orgId), this.weeks.employment(user.orgId, employeeId)]);
    const date = dayOrThrow(dto.date);
    const monday = mondayOf(date);
    const problem = weekEntriesProblem([{ date, minutes: dto.minutes }], monday, today, employment);
    if (problem) throw new BadRequestException(problem);
    const taskProject = await this.weeks.checkRefs(user.orgId, employeeId, [dto], monday);

    await this.prisma.$transaction(async (tx) => {
      const timesheetId = await this.weeks.openForEdit(tx, user.orgId, employeeId, monday);
      await this.assertDayFits(tx, timesheetId, date, dto.minutes);
      await tx.timesheetEntry.create({
        data: {
          timesheetId,
          date: toDate(date),
          projectId: dto.projectId || (dto.taskId ? taskProject.get(dto.taskId) ?? null : null),
          taskId: dto.taskId || null,
          minutes: dto.minutes,
          billable: dto.billable ?? true,
          note: dto.note?.trim() || null,
        },
      });
    });
    return this.weeks.view(employeeId, monday, today);
  }

  async updateEntry(user: JwtPayload, entryId: string, dto: UpdateEntryDto) {
    const employeeId = this.weeks.employeeOf(user);
    const entry = await this.ownEntry(user, employeeId, entryId);
    const [today, employment] = await Promise.all([this.weeks.today(user.orgId), this.weeks.employment(user.orgId, employeeId)]);
    const monday = toKey(entry.timesheet.weekStart);
    const date = dto.date === undefined ? toKey(entry.date) : dayOrThrow(dto.date);
    const minutes = dto.minutes ?? entry.minutes;
    const problem = weekEntriesProblem([{ date, minutes }], monday, today, employment);
    if (problem) throw new BadRequestException(problem);
    const projectId = dto.projectId === undefined ? entry.projectId : dto.projectId || null;
    const taskId = dto.taskId === undefined ? entry.taskId : dto.taskId || null;
    const taskProject = await this.weeks.checkRefs(user.orgId, employeeId, [{ projectId, taskId }], monday);

    await this.prisma.$transaction(async (tx) => {
      await this.weeks.reopen(tx, entry.timesheetId);
      await this.assertDayFits(tx, entry.timesheetId, date, minutes, entry.id);
      await tx.timesheetEntry.update({
        where: { id: entry.id },
        data: {
          date: toDate(date),
          projectId: projectId ?? (taskId ? taskProject.get(taskId) ?? null : null),
          taskId,
          minutes,
          billable: dto.billable ?? entry.billable,
          note: dto.note === undefined ? entry.note : dto.note?.trim() || null,
        },
      });
    });
    return this.weeks.view(employeeId, monday, today);
  }

  async deleteEntry(user: JwtPayload, entryId: string) {
    const employeeId = this.weeks.employeeOf(user);
    const entry = await this.ownEntry(user, employeeId, entryId);
    await this.prisma.$transaction(async (tx) => {
      await this.weeks.reopen(tx, entry.timesheetId);
      await tx.timesheetEntry.delete({ where: { id: entry.id } });
    });
    return this.weeks.view(employeeId, toKey(entry.timesheet.weekStart), await this.weeks.today(user.orgId));
  }

  async submit(user: JwtPayload, week: string) {
    const employeeId = this.weeks.employeeOf(user);
    const monday = mondayOf(dayOrThrow(week));
    const where = { employeeId_weekStart: { employeeId, weekStart: toDate(monday) } };
    const { count } = await this.prisma.timesheet.updateMany({
      where: { employeeId, weekStart: toDate(monday), status: { in: ['DRAFT', 'REJECTED'] }, entries: { some: {} } },
      data: { status: 'SUBMITTED', submittedAt: new Date(), decidedBy: null, decidedAt: null, decisionNote: null },
    });
    if (count === 0) {
      const sheet = await this.prisma.timesheet.findUnique({ where, select: { status: true, _count: { select: { entries: true } } } });
      if (sheet && sheet.status !== 'DRAFT' && sheet.status !== 'REJECTED') throw new ConflictException(`This week is already ${sheet.status.toLowerCase()}`);
      throw new BadRequestException('Log some hours before submitting this week');
    }
    return this.weeks.view(employeeId, monday, await this.weeks.today(user.orgId));
  }

  private async ownEntry(user: JwtPayload, employeeId: string, entryId: string) {
    const entry = await this.prisma.timesheetEntry.findFirst({
      where: { id: entryId, timesheet: { employeeId, orgId: user.orgId } },
      include: { timesheet: { select: { weekStart: true } } },
    });
    if (!entry) throw new NotFoundException('Entry not found');
    return entry;
  }

  // Runs after openForEdit/reopen has locked the timesheet row, so two saves can't both squeeze under the cap.
  private async assertDayFits(tx: Prisma.TransactionClient, timesheetId: string, date: DayKey, minutes: number, exceptId?: string) {
    const { _sum } = await tx.timesheetEntry.aggregate({
      where: { timesheetId, date: toDate(date), ...(exceptId ? { id: { not: exceptId } } : {}) },
      _sum: { minutes: true },
    });
    if ((_sum.minutes ?? 0) + minutes > MAX_DAY_MINUTES) throw new BadRequestException(`${date} adds up to more than 24 hours`);
  }
}
