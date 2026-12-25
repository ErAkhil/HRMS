import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { manageableEmployees } from '../attendance/attendance-scope';
import { countExits, EXIT_TASKS, parseExitTasks } from './exit-checklist.logic';
import { offboardableEmployees } from './offboarding-scope';
import { computeOnboardingSummary, toggleOnboardingTask } from './onboarding.logic';

const VISIBLE_DAYS = 90;

/** Exits shown on the offboarding page: upcoming ones and those of the last 90 days. */
function recentExits(orgId: string): Prisma.EmployeeWhereInput {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - VISIBLE_DAYS);
  return { orgId, exitReason: { not: null }, endDate: { gte: cutoff } };
}

@Injectable()
export class ExitChecklistService {
  constructor(private readonly prisma: PrismaService) {}

  async getRecords(user: JwtPayload) {
    const scope = offboardableEmployees(user);
    const remindScope = manageableEmployees(user);
    if (!scope || !remindScope) throw new ForbiddenException();
    const where = recentExits(user.orgId);
    const [employees, editable, remindable] = await Promise.all([
      this.prisma.employee.findMany({
        where,
        include: {
          department: { select: { name: true } },
          exitChecklist: { select: { tasks: true } },
          // What HR has to collect before they go.
          assets: { where: { orgId: user.orgId, status: 'ASSIGNED' }, select: { id: true, tag: true, name: true, category: true }, orderBy: [{ tag: 'asc' }, { id: 'asc' }] },
        },
        orderBy: { endDate: 'desc' },
      }),
      this.prisma.employee.findMany({ where: { AND: [scope, where] }, select: { id: true } }),
      this.prisma.employee.findMany({ where: { AND: [remindScope, where] }, select: { id: true } }),
    ]);
    const editableIds = new Set(editable.map((e) => e.id));
    const remindableIds = new Set(remindable.map((e) => e.id));

    return employees.map((emp) => ({
      id: emp.id,
      name: `${emp.firstName} ${emp.lastName}`,
      avatarUrl: emp.avatarUrl,
      role: emp.title,
      department: emp.department?.name ?? '—',
      lastDay: emp.endDate!.toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric',
      }),
      // Why someone leaves is between them, their manager and HR; other managers only see that they are leaving.
      reason: remindableIds.has(emp.id) ? emp.exitReason ?? 'Resignation' : null,
      tasks: remindableIds.has(emp.id) ? parseExitTasks(emp.exitChecklist?.tasks) : [],
      assets: remindableIds.has(emp.id) ? emp.assets : [],
      isActive: emp.isActive,
      canEdit: editableIds.has(emp.id),
      canRemind: remindableIds.has(emp.id),
    }));
  }

  async getStats(user: JwtPayload) {
    const today = new Date();
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);

    const [exitingThisMonth, exits] = await Promise.all([
      this.prisma.employee.count({
        where: { orgId: user.orgId, exitReason: { not: null }, endDate: { gte: monthStart, lt: nextMonth } },
      }),
      this.prisma.employee.findMany({
        where: recentExits(user.orgId),
        select: { exitChecklist: { select: { tasks: true } } },
      }),
    ]);

    return { exitingThisMonth, ...countExits(exits.map((e) => parseExitTasks(e.exitChecklist?.tasks))) };
  }

  async toggleTask(employeeId: string, taskId: number, done: boolean, user: JwtPayload) {
    const scope = offboardableEmployees(user);
    if (!scope) throw new ForbiddenException();
    if (!EXIT_TASKS.some((t) => t.id === taskId)) throw new NotFoundException('Exit task not found');
    const employee = await this.prisma.employee.findFirst({
      where: { AND: [scope, { id: employeeId, exitReason: { not: null } }] },
      select: { id: true },
    });
    if (!employee) throw new NotFoundException('Offboarding record not found, or you are not allowed to update it');

    const tasks = await this.prisma.$transaction(async (tx) => {
      await tx.exitChecklist.createMany({ data: [{ employeeId: employee.id }], skipDuplicates: true });
      // Locks the row so two people ticking at once don't overwrite each other.
      const [row] = await tx.$queryRaw<{ tasks: unknown }[]>`SELECT tasks FROM exit_checklists WHERE "employeeId" = ${employee.id} FOR UPDATE`;
      const next = toggleOnboardingTask(parseExitTasks(row?.tasks), taskId, done).tasks;
      await tx.exitChecklist.update({
        where: { employeeId: employee.id },
        data: { tasks: next as unknown as Prisma.InputJsonValue },
      });
      return next;
    });

    return { id: employee.id, tasks, ...computeOnboardingSummary(tasks) };
  }
}
