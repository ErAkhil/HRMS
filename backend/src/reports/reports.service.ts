import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PlanService } from '../plan/plan.service';
import { calendarLeaves, shownLeaveType } from './leave-visibility.logic';
import { analyticsMonths, hiresIn, leaversIn } from './analytics.logic';
import { taskListScope } from '../tasks/task-summary.logic';
import { reportsReach } from './reports-scope.logic';
import { orgTimeZone } from '../meetings/org-time-zone';
import { todayIn } from '../leave/leave-dates';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService, private readonly plans: PlanService) {}

  async getReportsData(user: JwtPayload) {
    const reach = reportsReach(user);
    if (!reach) throw new ForbiddenException('Reports are for managers and HR');
    const [totalEmployees, departments, openJobs, leaveStats, taskStats] = await Promise.all([
      this.prisma.employee.count({ where: reach.people }),
      this.prisma.department.findMany({
        where: { orgId: user.orgId },
        include: { _count: { select: { employees: { where: reach.people } } } },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      // Open positions are public on the careers page, so every reader sees the company figure.
      this.prisma.jobPosting.count({ where: { orgId: user.orgId, isActive: true } }),
      this.prisma.leaveRequest.groupBy({
        by: ['status'],
        where: { employee: reach.people },
        _count: { status: true },
      }),
      this.prisma.task.groupBy({
        by: ['status'],
        where: reach.tasks,
        _count: { status: true },
      }),
    ]);

    const leaveMap: Record<string, number> = {};
    for (const l of leaveStats) leaveMap[l.status] = l._count.status;

    const taskMap: Record<string, number> = {};
    for (const t of taskStats) taskMap[t.status] = t._count.status;

    const deptData = departments.map((d) => ({ name: d.name, count: d._count.employees }));
    return {
      scope: reach.scope,
      totalEmployees,
      openJobs,
      // A manager's team sits in a few departments; empty ones would only say where their reports aren't.
      deptData: reach.scope === 'team' ? deptData.filter((d) => d.count > 0) : deptData,
      leaveMap,
      taskMap,
    };
  }

  async getAnalytics(user: JwtPayload) {
    const timeZone = await orgTimeZone(this.prisma, user.orgId);
    const today = todayIn(timeZone);
    const months = analyticsMonths(today);

    const [hiresPerMonth, attritionPerMonth, depts, jobCounts] = await Promise.all([
      Promise.all(
        months.map((m) =>
          this.prisma.employee.count({ where: hiresIn(user.orgId, m) }),
        ),
      ),
      Promise.all(
        months.map((m) =>
          this.prisma.employee.count({ where: leaversIn(user.orgId, m, today, timeZone) }),
        ),
      ),
      this.prisma.department.findMany({
        where: { orgId: user.orgId },
        select: {
          name: true,
          _count: { select: { employees: { where: { isActive: true } } } },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.jobPosting.groupBy({
        by: ['department'],
        where: { orgId: user.orgId, isActive: true },
        _count: { _all: true },
      }),
    ]);

    const openRolesMap = new Map(jobCounts.map((r) => [r.department, r._count._all]));

    return {
      hireAttrition: months.map((m, i) => ({
        month: m.label,
        hires: hiresPerMonth[i],
        attrition: attritionPerMonth[i],
      })),
      deptStats: depts.map((d) => ({
        dept: d.name,
        headcount: d._count.employees,
        openRoles: openRolesMap.get(d.name) ?? 0,
      })),
    };
  }

  async getLeaveCalendar(month: number, year: number, user: JwtPayload) {
    const startDate = new Date(Date.UTC(year, month, 1));
    const endDate = new Date(Date.UTC(year, month + 1, 0));

    const leaves = await this.prisma.leaveRequest.findMany({
      where: {
        ...calendarLeaves(user),
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
      include: {
        employee: {
          select: {
            firstName: true, lastName: true, managerId: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: { startDate: 'asc' },
    });

    return leaves.map((l) => ({
      id: l.id,
      name: `${l.employee.firstName} ${l.employee.lastName.charAt(0)}.`,
      dept: l.employee.department?.name ?? '—',
      leaveType: shownLeaveType(user, l),
      status: l.status,
      startDate: l.startDate.toISOString(),
      endDate: l.endDate.toISOString(),
      days: Number(l.days),
    }));
  }

  async getCalendarData(month: number, year: number, user: JwtPayload) {
    const startDate = new Date(Date.UTC(year, month, 1));
    const endDate = new Date(Date.UTC(year, month + 1, 0));

    const dueTasks = () => this.prisma.task.findMany({
      where: { AND: [taskScope ?? {}, { dueDate: { gte: startDate, lte: endDate }, status: { not: 'DONE' } }] },
      include: { assignee: { select: { firstName: true, lastName: true } } },
      orderBy: { dueDate: 'asc' },
    });
    // The calendar is on every plan, tasks are not.
    // Only the tasks the caller could list on the task board.
    const taskScope = taskListScope(user);
    const showTasks = !!taskScope && await this.plans.hasPlan(user.orgId, 'PRO');
    const [leaves, tasks] = await Promise.all([
      this.prisma.leaveRequest.findMany({
        where: {
          ...calendarLeaves(user),
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
        include: { employee: { select: { firstName: true, lastName: true, managerId: true } } },
        orderBy: { startDate: 'asc' },
      }),
      showTasks ? dueTasks() : ([] as Awaited<ReturnType<typeof dueTasks>>),
    ]);

    return {
      leaveEvents: leaves.map((l) => ({
        id: l.id,
        type: 'leave' as const,
        title: `${l.employee.firstName} ${l.employee.lastName.charAt(0)}.`,
        status: l.status,
        leaveType: shownLeaveType(user, l),
        startDate: l.startDate.toISOString(),
        endDate: l.endDate.toISOString(),
      })),
      taskEvents: tasks.map((t) => ({
        id: t.id,
        type: 'task' as const,
        title: t.title,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate?.toISOString() ?? '',
        assignee: t.assignee
          ? `${t.assignee.firstName} ${t.assignee.lastName.charAt(0)}.`
          : null,
      })),
    };
  }
}
