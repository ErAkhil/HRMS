import { Injectable } from '@nestjs/common';
import { manageableEmployees } from '../attendance/attendance-scope';
import { toDate, todayIn } from '../leave/leave-dates';
import { TIME_OFF, approvableBy } from '../leave/leave-scope';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { AT_WORK_TODAY, FROM_ACTIVE } from './dashboard.logic';

/** The team list shows this many people; its totals always count everyone. */
const TEAM_LIST_SIZE = 50;

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  /** Attendance, leave and due dates are stored as calendar days, so "today" is the company's day, not the server's. */
  private async today(orgId: string) {
    const { timezone } = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { timezone: true } });
    return { timezone, today: toDate(todayIn(timezone)) };
  }

  async getManagerData(user: JwtPayload) {
    const { today, timezone } = await this.today(user.orgId);
    // A manager's figures cover their own reports, as attendance and leave do.
    const team = { AND: [manageableEmployees(user) ?? { id: '__none__' }, { isActive: true }] };
    const onLeaveToday = { status: 'APPROVED' as const, ...TIME_OFF, startDate: { lte: today }, endDate: { gte: today } };
    // For HR the whole company, unassigned tasks included.
    const reportsTasks = user.role === 'MANAGER' ? { assignee: team } : {};
    const time = (at: Date) => at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: timezone });

    const [employees, teamSize, presentCount, onLeaveCount, pendingLeave, taskStats, overdueTasks, pendingReviews] =
      await Promise.all([
        this.prisma.employee.findMany({
          where: team,
          include: {
            department: { select: { name: true } },
            attendance: { where: { date: today }, take: 1 },
            leaveRequests: { where: onLeaveToday, take: 1 },
          },
          orderBy: [{ firstName: 'asc' }, { id: 'asc' }],
          take: TEAM_LIST_SIZE,
        }),

        this.prisma.employee.count({ where: team }),

        // Everyone at work today, late arrivals included: "Late" is a kind of present, not an absence.
        this.prisma.employee.count({
          where: {
            ...team,
            leaveRequests: { none: onLeaveToday },
            attendance: { some: { date: today, ...AT_WORK_TODAY } },
          },
        }),

        this.prisma.employee.count({ where: { ...team, leaveRequests: { some: onLeaveToday } } }),

        this.prisma.leaveRequest.count({
          where: { AND: [approvableBy(user) ?? { id: '__none__' }, { status: 'PENDING' }, FROM_ACTIVE] },
        }),

        this.prisma.task.groupBy({
          by: ['status'],
          where: { orgId: user.orgId, ...reportsTasks },
          _count: { status: true },
        }),

        this.prisma.task.count({
          where: {
            orgId: user.orgId,
            ...reportsTasks,
            dueDate: { lt: today },
            status: { notIn: ['DONE'] },
          },
        }),

        this.prisma.performanceReview.count({
          where: { reviewee: team, status: 'PENDING' },
        }),
      ]);

    const teamMembers = employees.map((emp) => {
      const att = emp.attendance[0];
      const onLeave = emp.leaveRequests.length > 0;

      let status: string;
      let statusColor: string;
      let checkin: string;

      if (onLeave) {
        status = 'On Leave';
        statusColor = 'amber';
        checkin = '—';
      } else if (att?.status === 'REMOTE') {
        status = 'Remote';
        statusColor = 'indigo';
        checkin = att.checkIn ? time(att.checkIn) : '—';
      } else if (att?.status === 'LATE') {
        status = 'Late';
        statusColor = 'rose';
        checkin = att.checkIn ? time(att.checkIn) : '—';
      } else if (att?.checkIn) {
        status = 'Present';
        statusColor = 'emerald';
        checkin = time(att.checkIn);
      } else {
        status = 'Absent';
        statusColor = 'rose';
        checkin = '—';
      }

      return {
        id: emp.id,
        name: `${emp.firstName} ${emp.lastName}`.trim(),
        avatarUrl: emp.avatarUrl,
        status,
        statusColor,
        checkin,
        department: emp.department?.name ?? '—',
      };
    });

    const attendancePct = teamSize > 0 ? Math.round((presentCount / teamSize) * 100) : 0;

    const taskMap: Record<string, number> = {};
    for (const t of taskStats) taskMap[t.status] = t._count.status;

    return {
      teamMembers,
      teamSize,
      presentCount,
      onLeaveCount,
      attendancePct,
      pendingLeave,
      taskMap,
      overdueTasks,
      pendingReviews,
    };
  }

  async getLeadershipData(user: JwtPayload) {
    const [totalEmployees, departments, payrollRun, pendingLeave, openJobs, taskStats] =
      await Promise.all([
        this.prisma.employee.count({ where: { orgId: user.orgId, isActive: true } }),
        this.prisma.department.findMany({
          where: { org: { id: user.orgId } },
          include: { _count: { select: { employees: { where: { isActive: true } } } } },
        }),
        this.prisma.payrollRun.findFirst({
          where: { orgId: user.orgId },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.leaveRequest.count({
          where: { employee: { orgId: user.orgId, isActive: true }, status: 'PENDING' },
        }),
        this.prisma.jobPosting.count({ where: { orgId: user.orgId, isActive: true } }),
        this.prisma.task.groupBy({
          by: ['status'],
          where: { orgId: user.orgId },
          _count: { status: true },
        }),
      ]);

    const taskMap: Record<string, number> = {};
    for (const t of taskStats) taskMap[t.status] = t._count.status;

    return {
      totalEmployees,
      deptHealth: departments.map((d) => ({ name: d.name, headcount: d._count.employees })),
      totalPayroll: payrollRun ? Number(payrollRun.totalGross) : 0,
      pendingLeave,
      openJobs,
      taskMap,
    };
  }
}
