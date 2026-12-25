import { Injectable } from '@nestjs/common';
import { toDate } from '../leave/leave-dates';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import {
  approvalsSummary, hiringSummary, payrollSummary, peopleSummary, todayCounts, todaySummary, upcomingAnniversaries,
} from './hr-insights';
import { orgDay } from './org-day';

@Injectable()
export class HrDashboardService {
  constructor(private prisma: PrismaService) {}

  async getHrData(user: JwtPayload) {
    const { timezone, workDays, todayKey } = await orgDay(this.prisma, user.orgId);
    const today = toDate(todayKey);
    const ctx = { user, todayKey, timezone, workDays };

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
        where: { employee: { orgId: user.orgId, isActive: true }, date: today },
        _count: true,
      }),
      this.prisma.employee.count({ where: { orgId: user.orgId, isActive: true } }),
      this.prisma.leaveRequest.count({ where: { employee: { orgId: user.orgId, isActive: true }, status: 'PENDING' } }),
      this.prisma.performanceReview.count({ where: { reviewee: { orgId: user.orgId, isActive: true }, status: 'PENDING' } }),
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
        where: { employee: { orgId: user.orgId, isActive: true }, status: 'PENDING' },
        include: { employee: { select: { firstName: true, lastName: true } } },
        orderBy: { createdAt: 'asc' },
        take: 5,
      }),
      user.employeeId
        ? this.prisma.employee.findFirst({
            where: { id: user.employeeId, orgId: user.orgId },
            select: { firstName: true },
          })
        : Promise.resolve(null),
    ]);

    const sm = todayCounts(attGroups);
    const [people, todayData, approvals, payroll, hiring, anniversaries] = await Promise.all([
      peopleSummary(this.prisma, ctx, headcount),
      todaySummary(this.prisma, ctx, sm),
      approvalsSummary(this.prisma, ctx, pendingLeaveCount, pendingReviewsCount),
      payrollSummary(this.prisma, ctx),
      hiringSummary(this.prisma, ctx, openJobsCount),
      upcomingAnniversaries(this.prisma, ctx),
    ]);

    return {
      userName: employeeFirst?.firstName ?? user.email.split('@')[0],
      headcount,
      pendingLeaveCount,
      pendingReviewsCount,
      openJobsCount,
      attendance: { present: sm.PRESENT, late: sm.LATE, onLeave: sm.ON_LEAVE, remote: sm.REMOTE },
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
          name: `${r.employee.firstName} ${r.employee.lastName}`.trim(),
          department: r.employee.department?.name ?? '—',
          progress,
          day: Math.max(1, Math.min(daysSinceStart, 30)),
        };
      }),
      pendingLeaveItems: pendingLeaveItems.map((l) => ({
        id: l.id,
        employeeName: `${l.employee.firstName} ${l.employee.lastName}`.trim(),
        leaveType: l.leaveType,
        days: Number(l.days),
        startDate: l.startDate.toISOString(),
      })),
      people,
      today: todayData,
      approvals,
      payroll,
      hiring,
      anniversaries,
    };
  }
}
