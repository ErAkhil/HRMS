import { Injectable, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SessionStateService } from '../auth/session-state.service';
import { AuditService } from '../audit/audit.service';
import { reassignReports, reassignmentAudit, systemActor, type Reassignment } from '../employees/reassign-reports';
import { clearDepartmentHeads } from '../employees/department-heads';
import { OWNER_ACCOUNT } from '../auth/owner-account';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { manageableEmployees } from '../attendance/attendance-scope';
import { offboardableEmployees } from './offboarding-scope';
import type { CreateOnboardingDto } from './dto/create-onboarding.dto';
import type { InitiateOffboardingDto } from './dto/initiate-offboarding.dto';
import {
  computeOnboardingSummary,
  daysUntil,
  endsBeforeJoining,
  parseOnboardingTasks,
  toggleOnboardingTask,
} from './onboarding.logic';

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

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
    private readonly sessions: SessionStateService,
    private readonly audit: AuditService,
  ) {}

  async getRecords(user: JwtPayload) {
    const today = new Date();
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
        startDate: r.employee.startDate.toLocaleDateString('en-US', {
          month: 'short', day: 'numeric', year: 'numeric',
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
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const weekEnd = new Date(today.getTime() + 7 * 86_400_000);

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

  async initiateOffboarding(dto: InitiateOffboardingDto, user: JwtPayload) {
    if (dto.employeeId === user.employeeId) throw new BadRequestException('You cannot offboard yourself');
    const scope = offboardableEmployees(user);
    if (!scope) throw new ForbiddenException();
    const employee = await this.prisma.employee.findFirst({
      where: { AND: [scope, { id: dto.employeeId, isActive: true }] },
      select: { id: true, exitReason: true, startDate: true },
    });
    if (!employee) throw new NotFoundException('Active employee not found, or you are not allowed to offboard them');
    if (employee.exitReason) throw new BadRequestException('This employee is already being offboarded');

    const lastDay = new Date(dto.lastWorkingDay);
    if (endsBeforeJoining(lastDay, employee.startDate)) throw new BadRequestException('The last working day cannot be before the day they joined');
    await this.prisma.$transaction([
      this.prisma.employee.update({
        where: { id: employee.id },
        data: { endDate: lastDay, exitReason: dto.reason || 'Resignation' },
      }),
      // An earlier exit that was cancelled may have left ticks behind.
      this.prisma.exitChecklist.deleteMany({ where: { employeeId: employee.id } }),
    ]);
    // They keep access through their last working day; the nightly job deactivates future exits.
    if (lastDay < startOfToday()) await this.deactivateEmployees([employee.id], user);
    return { success: true };
  }

  /** Active people this user may offboard. */
  async getActiveEmployees(user: JwtPayload) {
    const scope = offboardableEmployees(user);
    if (!scope) return [];
    return this.prisma.employee.findMany({
      where: { AND: [scope, { isActive: true, exitReason: null }] },
      select: { id: true, firstName: true, lastName: true, title: true },
      orderBy: { firstName: 'asc' },
    });
  }

  /** Deactivates employees whose last working day has passed, together with their login. */
  async deactivateExpiredExits() {
    const due = await this.prisma.employee.findMany({
      where: { isActive: true, exitReason: { not: null }, endDate: { lt: startOfToday() }, NOT: { user: OWNER_ACCOUNT } },
      select: { id: true },
    });
    return due.length ? this.deactivateEmployees(due.map((e) => e.id)) : 0;
  }

  /**
   * Switches people off together with their logins. Their active reports move by the default rule in
   * reassignReports() (to the leaver's own manager, else to nobody) in the same transaction. `actor` is the person
   * who did it; the nightly job has none, so its audit entries name the scheduled job.
   */
  private async deactivateEmployees(ids: string[], actor?: JwtPayload) {
    const rows = await this.prisma.employee.findMany({
      where: { id: { in: ids }, NOT: { user: OWNER_ACCOUNT } },
      select: { id: true, userId: true, orgId: true, firstName: true, lastName: true, managerId: true },
    });
    if (!rows.length) return 0;
    const leaving = rows.map((r) => r.id);
    const moves = await this.prisma.$transaction(async (tx) => {
      const moves: { orgId: string; move: Reassignment }[] = [];
      for (const row of rows) {
        const move = await reassignReports(tx, row.orgId, row, undefined, leaving);
        if (move) moves.push({ orgId: row.orgId, move });
        await clearDepartmentHeads(tx, row.orgId, [row.id]);
      }
      await tx.employee.updateMany({ where: { id: { in: leaving } }, data: { isActive: false } });
      await tx.user.updateMany({ where: { id: { in: rows.map((r) => r.userId) } }, data: { isActive: false, tokenVersion: { increment: 1 } } });
      return moves;
    });
    this.sessions.invalidate(...rows.map((r) => r.userId));
    for (const { orgId, move } of moves) await this.audit.log(actor ?? systemActor(orgId), reassignmentAudit(move));
    return rows.length;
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
