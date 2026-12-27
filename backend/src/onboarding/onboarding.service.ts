import { Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { manageableEmployees } from '../attendance/attendance-scope';
import type { CreateOnboardingDto } from './dto/create-onboarding.dto';
import {
  computeOnboardingSummary,
  daysUntil,
  parseOnboardingTasks,
  toggleOnboardingTask,
} from './onboarding.logic';
import { companyToday, monthStartOf } from './company-today';
import { addDays, toDate } from '../leave/leave-dates';
import { zonedInstant } from '../attendance/attendance-time';
import { storedDay } from '../attendance/settle-window.logic';

const DEFAULT_TASKS = [
  { id: 1, title: 'IT Setup & Equipment', done: false },
  { id: 2, title: 'Badge & Access Cards', done: false },
  { id: 3, title: 'HR Documentation', done: false },
  { id: 4, title: 'Team Introduction', done: false },
  { id: 5, title: 'Complete Onboarding Courses', done: false },
];

const OPEN = { status: { in: ['IN_PROGRESS', 'NOT_STARTED'] } } satisfies Prisma.OnboardingRecordWhereInput;

/** Active people this user manages who are not being onboarded already. */
function onboardableEmployees(user: JwtPayload): Prisma.EmployeeWhereInput | null {
  const scope = manageableEmployees(user);
  return scope && { ...scope, isActive: true, onboardings: { none: OPEN } };
}

@Injectable()
export class OnboardingService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async getRecords(user: JwtPayload) {
    const company = await companyToday(this.prisma, user.orgId);
    const today = toDate(company.today);
    const scope = manageableEmployees(user);
    const where = { employee: { orgId: user.orgId, isActive: true }, ...OPEN } satisfies Prisma.OnboardingRecordWhereInput;

    const [records, editable] = await Promise.all([
      this.prisma.onboardingRecord.findMany({
        where,
        include: {
          employee: {
            select: {
              id: true, firstName: true, lastName: true, avatarUrl: true,
              title: true, startDate: true,
              department: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      scope ? this.prisma.onboardingRecord.findMany({ where: { AND: [where, { employee: scope }] }, select: { id: true } }) : ([] as { id: string }[]),
    ]);
    const editableIds = new Set(editable.map((r) => r.id));

    return records.map((r) => {
      const tasks = parseOnboardingTasks(r.tasks);
      const summary = computeOnboardingSummary(tasks);
      const daysRemaining = r.dueDate ? daysUntil(r.dueDate, today) : null;

      return {
        id: r.id,
        employeeId: r.employee.id,
        name: `${r.employee.firstName} ${r.employee.lastName}`,
        avatarUrl: r.employee.avatarUrl,
        role: r.employee.title,
        department: r.employee.department?.name ?? '—',
        startDate: toDate(storedDay(r.employee.startDate, company.timezone)).toLocaleDateString('en-US', {
          month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
        }),
        progress: summary.progress,
        pendingTasks: summary.pending,
        daysRemaining,
        status: r.status,
        tasks,
        canEdit: editableIds.has(r.id),
      };
    });
  }

  async getStats(user: JwtPayload) {
    const { today: day, timezone } = await companyToday(this.prisma, user.orgId);
    const today = toDate(day);
    const monthStart = zonedInstant(monthStartOf(day), 0, timezone);
    const weekEnd = toDate(addDays(day, 7));

    const [inProgress, completedThisMonth, completingThisWeek] = await Promise.all([
      this.prisma.onboardingRecord.count({
        where: { employee: { orgId: user.orgId, isActive: true }, ...OPEN },
      }),
      this.prisma.onboardingRecord.count({
        where: {
          employee: { orgId: user.orgId },
          status: 'COMPLETED',
          updatedAt: { gte: monthStart },
        },
      }),
      this.prisma.onboardingRecord.count({
        where: {
          employee: { orgId: user.orgId, isActive: true },
          status: 'IN_PROGRESS',
          dueDate: { gte: today, lte: weekEnd },
        },
      }),
    ]);

    return { inProgress, completedThisMonth, completingThisWeek };
  }

  /** People this user may start onboarding for. */
  async getAvailableEmployees(user: JwtPayload) {
    const scope = onboardableEmployees(user);
    if (!scope) return [];
    return this.prisma.employee.findMany({
      where: scope,
      select: { id: true, firstName: true, lastName: true, title: true },
      orderBy: { firstName: 'asc' },
    });
  }

  async start(dto: CreateOnboardingDto, user: JwtPayload) {
    const scope = onboardableEmployees(user);
    if (!scope) throw new ForbiddenException();

    await this.prisma.$transaction(async (tx) => {
      // Locks the person so two people starting at once don't create two checklists.
      await tx.$queryRaw`SELECT id FROM employees WHERE id = ${dto.employeeId} AND "orgId" = ${user.orgId} FOR UPDATE`;
      const target = await tx.employee.findFirst({ where: { AND: [scope, { id: dto.employeeId }] }, select: { id: true } });
      if (!target) throw new NotFoundException('Active employee not found, already being onboarded, or you are not allowed to onboard them');
      await tx.onboardingRecord.create({
        data: {
          employeeId: target.id,
          status: 'IN_PROGRESS',
          startDate: new Date(dto.startDate),
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          tasks: DEFAULT_TASKS,
        },
      });
    });

    return { success: true };
  }

  async toggleTask(recordId: string, taskId: number, done: boolean, user: JwtPayload) {
    const scope = manageableEmployees(user);
    if (!scope) throw new ForbiddenException();
    const record = await this.prisma.onboardingRecord.findFirst({
      where: { id: recordId, employee: scope },
      select: { id: true },
    });
    if (!record) throw new NotFoundException('Onboarding record not found, or you are not allowed to update it');

    return this.prisma.$transaction(async (tx) => {
      // Locks the row so two people ticking at once don't overwrite each other.
      const [row] = await tx.$queryRaw<{ tasks: unknown }[]>`SELECT tasks FROM onboarding_records WHERE id = ${record.id} FOR UPDATE`;
      const { tasks, found } = toggleOnboardingTask(parseOnboardingTasks(row?.tasks), taskId, done);
      if (!found) throw new NotFoundException('Onboarding task not found');

      const summary = computeOnboardingSummary(tasks);
      await tx.onboardingRecord.update({
        where: { id: record.id },
        data: { tasks: tasks as unknown as Prisma.InputJsonValue, status: summary.status },
      });
      return { id: record.id, tasks, ...summary };
    });
  }
}
