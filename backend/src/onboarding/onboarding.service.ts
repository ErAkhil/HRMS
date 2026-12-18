import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SessionStateService } from '../auth/session-state.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateOnboardingDto } from './dto/create-onboarding.dto';
import type { InitiateOffboardingDto } from './dto/initiate-offboarding.dto';
import {
  computeOnboardingSummary,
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

export const EXIT_TASKS = [
  { label: 'Assets Return', done: false },
  { label: 'Knowledge Transfer', done: false },
  { label: 'Exit Interview', done: false },
  { label: 'Final Settlement', done: false },
];

@Injectable()
export class OnboardingService {
  constructor(private readonly prisma: PrismaService, private readonly sessions: SessionStateService) {}

  async getRecords(user: JwtPayload) {
    const today = new Date();

    const records = await this.prisma.onboardingRecord.findMany({
      where: {
        employee: { orgId: user.orgId },
        status: { in: ['IN_PROGRESS', 'NOT_STARTED'] },
      },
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
    });

    return records.map((r) => {
      const tasks = parseOnboardingTasks(r.tasks);
      const summary = computeOnboardingSummary(tasks);
      const dueDate = r.dueDate ? new Date(r.dueDate) : null;
      const daysRemaining = dueDate
        ? Math.max(0, Math.ceil((dueDate.getTime() - today.getTime()) / 86_400_000))
        : null;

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
        where: {
          employee: { orgId: user.orgId },
          status: { in: ['IN_PROGRESS', 'NOT_STARTED'] },
        },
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
          employee: { orgId: user.orgId },
          status: 'IN_PROGRESS',
          dueDate: { gte: today, lte: weekEnd },
        },
      }),
    ]);

    return { inProgress, completedThisMonth, completingThisWeek };
  }

  async getOffboardingRecords(user: JwtPayload) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 90);

    const employees = await this.prisma.employee.findMany({
      where: {
        orgId: user.orgId,
        exitReason: { not: null },
        endDate: { not: null, gte: cutoff },
      },
      include: { department: { select: { name: true } } },
      orderBy: { endDate: 'desc' },
    });

    return employees.map((emp) => ({
      id: emp.id,
      name: `${emp.firstName} ${emp.lastName}`,
      avatarUrl: emp.avatarUrl,
      role: emp.title,
      department: emp.department?.name ?? '—',
      lastDay: emp.endDate!.toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric',
      }),
      reason: emp.exitReason ?? 'Resignation',
      tasks: EXIT_TASKS,
    }));
  }

  async initiateOffboarding(dto: InitiateOffboardingDto, user: JwtPayload) {
    if (dto.employeeId === user.employeeId) throw new BadRequestException('You cannot offboard yourself');
    const employee = await this.prisma.employee.findFirst({
      where: { id: dto.employeeId, orgId: user.orgId, isActive: true },
      select: { id: true, userId: true, exitReason: true },
    });
    if (!employee) throw new NotFoundException('Active employee not found');
    if (employee.exitReason) throw new BadRequestException('This employee is already being offboarded');

    const lastDay = new Date(dto.lastWorkingDay);
    await this.prisma.employee.update({
      where: { id: employee.id },
      data: { endDate: lastDay, exitReason: dto.reason || 'Resignation' },
    });
    // They keep access through their last working day; the nightly job deactivates future exits.
    if (lastDay < startOfToday()) await this.deactivateEmployees([employee.id]);
    return { success: true };
  }

  async getActiveEmployees(user: JwtPayload) {
    return this.prisma.employee.findMany({
      where: { orgId: user.orgId, isActive: true, exitReason: null },
      select: { id: true, firstName: true, lastName: true, title: true },
      orderBy: { firstName: 'asc' },
    });
  }

  async getOffboardingStats(user: JwtPayload) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    monthEnd.setHours(23, 59, 59, 999);

    const [exitingThisMonth, totalDeparted] = await Promise.all([
      this.prisma.employee.count({
        where: {
          orgId: user.orgId,
          exitReason: { not: null },
          endDate: { gte: monthStart, lte: monthEnd },
        },
      }),
      this.prisma.employee.count({
        where: { orgId: user.orgId, isActive: false, endDate: { not: null } },
      }),
    ]);

    return {
      exitingThisMonth,
      assetsPending: exitingThisMonth,
      exitInterviews: exitingThisMonth,
      completed: totalDeparted,
    };
  }

  /** Deactivates employees whose last working day has passed, together with their login. */
  async deactivateExpiredExits() {
    const due = await this.prisma.employee.findMany({
      where: { isActive: true, exitReason: { not: null }, endDate: { lt: startOfToday() } },
      select: { id: true },
    });
    if (due.length) await this.deactivateEmployees(due.map((e) => e.id));
    return due.length;
  }

  private async deactivateEmployees(ids: string[]) {
    const rows = await this.prisma.employee.findMany({ where: { id: { in: ids } }, select: { userId: true } });
    await this.prisma.$transaction([
      this.prisma.employee.updateMany({ where: { id: { in: ids } }, data: { isActive: false } }),
      this.prisma.user.updateMany({ where: { id: { in: rows.map((r) => r.userId) } }, data: { isActive: false } }),
    ]);
    this.sessions.invalidate(...rows.map((r) => r.userId));
  }

  async createOrUpdate(dto: CreateOnboardingDto, user: JwtPayload) {
    const target = await this.prisma.employee.findFirst({ where: { id: dto.employeeId, orgId: user.orgId }, select: { id: true } });
    if (!target) throw new NotFoundException('Employee not found');
    const existing = await this.prisma.onboardingRecord.findFirst({
      where: { employeeId: dto.employeeId },
      select: { id: true },
    });

    if (existing) {
      await this.prisma.onboardingRecord.update({
        where: { id: existing.id },
        data: { status: 'IN_PROGRESS', startDate: new Date(dto.startDate) },
      });
    } else {
      await this.prisma.onboardingRecord.create({
        data: {
          employeeId: dto.employeeId,
          status: 'IN_PROGRESS',
          startDate: new Date(dto.startDate),
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          tasks: DEFAULT_TASKS,
        },
      });
    }

    return { success: true };
  }

  async toggleTask(recordId: string, taskId: number, done: boolean, user: JwtPayload) {
    const record = await this.prisma.onboardingRecord.findFirst({
      where: { id: recordId, employee: { orgId: user.orgId } },
      select: { id: true, tasks: true },
    });
    if (!record) throw new NotFoundException('Onboarding record not found');

    const current = parseOnboardingTasks(record.tasks);
    const { tasks, found } = toggleOnboardingTask(current, taskId, done);
    if (!found) throw new NotFoundException('Onboarding task not found');

    const summary = computeOnboardingSummary(tasks);
    await this.prisma.onboardingRecord.update({
      where: { id: record.id },
      data: {
        tasks: tasks as unknown as Prisma.InputJsonValue,
        status: summary.status,
      },
    });

    return { id: record.id, tasks, ...summary };
  }
}
