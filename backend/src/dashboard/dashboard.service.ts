import { Injectable } from '@nestjs/common';
import { manageableEmployees } from '../attendance/attendance-scope';
import { toDate, todayIn } from '../leave/leave-dates';
import { TIME_OFF, approvableBy } from '../leave/leave-scope';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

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

        // Matches the "Present" and "Remote" labels below.
        this.prisma.employee.count({
          where: {
            ...team,
            leaveRequests: { none: onLeaveToday },
            attendance: { some: { date: today, OR: [{ status: 'REMOTE' }, { status: { not: 'LATE' }, checkIn: { not: null } }] } },
          },
        }),

        this.prisma.employee.count({ where: { ...team, leaveRequests: { some: onLeaveToday } } }),

        this.prisma.leaveRequest.count({
          where: { ...(approvableBy(user) ?? { id: '__none__' }), status: 'PENDING' },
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
        name: `${emp.firstName} ${emp.lastName}`,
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
          where: { employee: { orgId: user.orgId }, status: 'PENDING' },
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

  async getHrData(user: JwtPayload) {
    const { today } = await this.today(user.orgId);

    const [
      attGroups,
      headcount,
      pendingLeaveCount,
      pendingReviewsCount,
      openJobsCount,
      jobPostings,
      deptData,
      onboardingRecs,
      pendingLeaveItems,
      employeeFirst,
    ] = await Promise.all([
      this.prisma.attendanceRecord.groupBy({
        by: ['status'],
        where: { employee: { orgId: user.orgId }, date: today },
        _count: true,
      }),
      this.prisma.employee.count({ where: { orgId: user.orgId, isActive: true } }),
      this.prisma.leaveRequest.count({ where: { employee: { orgId: user.orgId }, status: 'PENDING' } }),
      this.prisma.performanceReview.count({ where: { reviewee: { orgId: user.orgId }, status: 'PENDING' } }),
      this.prisma.jobPosting.count({ where: { orgId: user.orgId, isActive: true } }),
      this.prisma.jobPosting.findMany({
        where: { orgId: user.orgId, isActive: true },
        include: { _count: { select: { candidates: true } } },
        orderBy: { postedAt: 'desc' },
        take: 5,
      }),
      this.prisma.department.findMany({
        where: { orgId: user.orgId },
        include: { _count: { select: { employees: { where: { isActive: true } } } } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.onboardingRecord.findMany({
        where: {
          employee: { orgId: user.orgId },
          status: { in: ['IN_PROGRESS', 'NOT_STARTED'] },
        },
        include: {
          employee: {
            select: {
              firstName: true, lastName: true, startDate: true,
              department: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      this.prisma.leaveRequest.findMany({
        where: { employee: { orgId: user.orgId }, status: 'PENDING' },
        include: { employee: { select: { firstName: true, lastName: true } } },
        orderBy: { createdAt: 'asc' },
        take: 5,
      }),
      user.employeeId
        ? this.prisma.employee.findUnique({
            where: { id: user.employeeId },
            select: { firstName: true },
          })
        : Promise.resolve(null),
    ]);

    const sm = Object.fromEntries(attGroups.map((g) => [g.status, g._count]));

    return {
      userName: employeeFirst?.firstName ?? user.email.split('@')[0],
      headcount,
      pendingLeaveCount,
      pendingReviewsCount,
      openJobsCount,
      attendance: {
        present: sm['PRESENT'] ?? 0,
        late: sm['LATE'] ?? 0,
        onLeave: sm['ON_LEAVE'] ?? 0,
        remote: sm['REMOTE'] ?? 0,
      },
      jobPostings: jobPostings.map((j) => ({
        id: j.id,
        title: j.title,
        department: j.department,
        candidateCount: j._count.candidates,
        type: j.type,
      })),
      deptHeadcount: deptData.map((d) => ({ dept: d.name, count: d._count.employees })),
      onboarding: onboardingRecs.map((r) => {
        const tasks: { done: boolean }[] = Array.isArray(r.tasks)
          ? (r.tasks as { done: boolean }[])
          : [];
        const done = tasks.filter((t) => t.done).length;
        const progress = tasks.length > 0 ? Math.round((done / tasks.length) * 100) : 0;
        const daysSinceStart = Math.floor(
          (today.getTime() - new Date(r.employee.startDate).getTime()) / 86_400_000,
        );
        return {
          id: r.id,
          name: `${r.employee.firstName} ${r.employee.lastName}`,
          department: r.employee.department?.name ?? '—',
          progress,
          day: Math.max(1, Math.min(daysSinceStart, 30)),
        };
      }),
      pendingLeaveItems: pendingLeaveItems.map((l) => ({
        id: l.id,
        employeeName: `${l.employee.firstName} ${l.employee.lastName}`,
        leaveType: l.leaveType,
        days: Number(l.days),
        startDate: l.startDate.toISOString(),
      })),
    };
  }
}
