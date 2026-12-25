import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { toDate, toKey, todayIn, type DayKey } from '../leave/leave-dates';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { dayTotals, isEditable, OPEN_PROJECTS, weekDays, type Employment } from './timesheets.logic';

const none = <T>() => Promise.resolve<T[]>([]);

type Ref = { projectId?: string | null; taskId?: string | null };

/** Reading a week and checking what it may point at; shared by the employee and approver services. */
@Injectable()
export class TimesheetWeekService {
  constructor(private readonly prisma: PrismaService) {}

  employeeOf(user: JwtPayload): string {
    if (!user.employeeId) throw new BadRequestException('Your account has no employee profile, so it has no timesheet');
    return user.employeeId;
  }

  async today(orgId: string): Promise<DayKey> {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, select: { timezone: true } });
    if (!org) throw new NotFoundException('Organization not found');
    return todayIn(org.timezone);
  }

  async employment(orgId: string, employeeId: string): Promise<Employment> {
    const e = await this.prisma.employee.findFirst({ where: { id: employeeId, orgId }, select: { startDate: true, endDate: true } });
    if (!e) throw new NotFoundException('Employee not found');
    return { start: toKey(e.startDate), end: e.endDate ? toKey(e.endDate) : null };
  }

  /** The week as the grid shows it; nothing is created when there is no timesheet yet. */
  async view(employeeId: string, monday: DayKey, today: DayKey) {
    const days = weekDays(monday);
    const [sheet, attendance, employee] = await Promise.all([
      this.prisma.timesheet.findUnique({
        where: { employeeId_weekStart: { employeeId, weekStart: toDate(monday) } },
        include: {
          entries: {
            include: { project: { select: { id: true, name: true } }, task: { select: { id: true, title: true } } },
            orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
          },
        },
      }),
      this.prisma.attendanceRecord.findMany({
        where: { employeeId, date: { gte: toDate(days[0]), lte: toDate(days[6]) } },
        select: { date: true, hoursWorked: true },
      }),
      this.prisma.employee.findUnique({ where: { id: employeeId }, select: { firstName: true, lastName: true } }),
    ]);

    const entries = (sheet?.entries ?? []).map((e) => ({
      id: e.id,
      date: toKey(e.date),
      projectId: e.projectId,
      project: e.project,
      taskId: e.taskId,
      task: e.task,
      minutes: e.minutes,
      billable: e.billable,
      note: e.note,
    }));
    const clocked = new Map(attendance.map((a) => [toKey(a.date), a.hoursWorked === null ? null : Math.round(Number(a.hoursWorked) * 60)]));
    const status = sheet?.status ?? 'DRAFT';
    return {
      id: sheet?.id ?? null,
      employeeId,
      employeeName: employee ? `${employee.firstName} ${employee.lastName}`.trim() : '',
      weekStart: monday,
      days,
      today,
      status,
      editable: isEditable(status),
      submittedAt: sheet?.submittedAt ?? null,
      decidedAt: sheet?.decidedAt ?? null,
      decisionNote: sheet?.decisionNote ?? null,
      entries,
      dayTotals: dayTotals(entries, days),
      totalMinutes: entries.reduce((sum, e) => sum + e.minutes, 0),
      billableMinutes: entries.filter((e) => e.billable).reduce((sum, e) => sum + e.minutes, 0),
      clockedMinutes: days.map((d) => clocked.get(d) ?? null),
    };
  }

  /**
   * Checks every project and task against the org and the person, and returns each task's project so an
   * entry logged against a task still counts towards that project in reports.
   */
  async checkRefs(orgId: string, employeeId: string, refs: readonly Ref[], monday: DayKey): Promise<Map<string, string | null>> {
    const projectIds = [...new Set(refs.map((r) => r.projectId).filter((id): id is string => !!id))];
    const taskIds = [...new Set(refs.map((r) => r.taskId).filter((id): id is string => !!id))];
    const [projects, tasks] = await Promise.all([
      projectIds.length
        ? this.prisma.project.findMany({ where: { id: { in: projectIds }, orgId }, select: { id: true, status: true } })
        : none<{ id: string; status: string }>(),
      taskIds.length
        ? this.prisma.task.findMany({
            // A task they already logged hours against stays usable after it is handed to someone else, or the week could never be saved again.
            where: { id: { in: taskIds }, orgId, OR: [{ assigneeId: employeeId }, { timesheetEntries: { some: { timesheet: { employeeId } } } }] },
            select: { id: true, projectId: true },
          })
        : none<{ id: string; projectId: string | null }>(),
    ]);
    if (projects.length !== projectIds.length) throw new BadRequestException('Project not found');
    await this.checkOpen(employeeId, monday, projects.filter((p) => !(OPEN_PROJECTS as readonly string[]).includes(p.status)).map((p) => p.id));
    if (tasks.length !== taskIds.length) throw new BadRequestException('You can only log time against tasks assigned to you');

    const taskProject = new Map(tasks.map((t) => [t.id, t.projectId]));
    for (const r of refs) {
      if (r.projectId && r.taskId && taskProject.get(r.taskId) !== r.projectId) {
        throw new BadRequestException('That task belongs to a different project');
      }
    }
    return taskProject;
  }

  /** A closed project takes no new hours; ones already in this week stay, or the week could never be saved again. */
  private async checkOpen(employeeId: string, monday: DayKey, closedIds: string[]) {
    if (!closedIds.length) return;
    const kept = await this.prisma.timesheetEntry.findMany({
      where: { projectId: { in: closedIds }, timesheet: { employeeId, weekStart: toDate(monday) } },
      select: { projectId: true },
      distinct: ['projectId'],
    });
    if (kept.length < closedIds.length) throw new BadRequestException('That project is completed or cancelled, so it no longer takes hours');
  }

  /**
   * Makes sure the week's timesheet exists and may still change, and locks its row until the transaction ends,
   * so a submit can't slip in between this check and the entry writes. Editing a rejected week reopens it.
   */
  async openForEdit(tx: Prisma.TransactionClient, orgId: string, employeeId: string, monday: DayKey) {
    const sheet = await tx.timesheet.upsert({
      where: { employeeId_weekStart: { employeeId, weekStart: toDate(monday) } },
      create: { orgId, employeeId, weekStart: toDate(monday) },
      update: {},
      select: { id: true },
    });
    await this.reopen(tx, sheet.id);
    return sheet.id;
  }

  async reopen(tx: Prisma.TransactionClient, timesheetId: string) {
    const { count } = await tx.timesheet.updateMany({
      where: { id: timesheetId, status: { in: ['DRAFT', 'REJECTED'] } },
      data: { status: 'DRAFT' },
    });
    if (count === 0) throw new ConflictException('This week is already submitted or approved, so it can no longer be changed');
  }
}
