import { Injectable } from '@nestjs/common';
import type { AttendanceStatus, Prisma } from '@prisma/client';
import { addDays, toDate, toKey, type DayKey } from '../leave/leave-dates';
import { PrismaService } from '../prisma/prisma.service';
import { PENDING_TASK, dueBefore } from '../tasks/task-summary.logic';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { averageClock, dayRange, monthOf, round1, tenureMonths, workingDaysSoFar } from './dashboard.logic';
import { orgDay } from './org-day';

const UPCOMING_LEAVE_SHOWN = 5;
const HOLIDAYS_SHOWN = 3;

const PROFILE_SELECT = {
  firstName: true, lastName: true, employeeCode: true, title: true, email: true, phone: true, avatarUrl: true,
  employmentType: true, startDate: true,
  department: { select: { name: true } },
  manager: { select: { firstName: true, lastName: true, title: true } },
  workSchedule: { select: { name: true, startTime: true, endTime: true } },
  _count: { select: { reports: { where: { isActive: true } } } },
} as const;

const MONTH_STATUSES = ['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'ON_LEAVE', 'REMOTE', 'ON_DUTY'] as const satisfies readonly AttendanceStatus[];

@Injectable()
export class MyDashboardService {
  constructor(private prisma: PrismaService) {}

  async getMine(user: JwtPayload) {
    const { timezone, workDays, todayKey } = await orgDay(this.prisma, user.orgId);
    const month = monthOf(todayKey);
    const [holidaysSoFar, holidaysAhead, mine] = await Promise.all([
      this.prisma.holiday.findMany({
        where: { orgId: user.orgId, optional: false, date: dayRange(month.first, todayKey) },
        select: { date: true },
      }),
      this.prisma.holiday.findMany({
        where: { orgId: user.orgId, date: { gte: toDate(todayKey) } },
        select: { date: true, name: true, optional: true },
        orderBy: [{ date: 'asc' }, { id: 'asc' }],
        take: HOLIDAYS_SHOWN,
      }),
      this.ownData(user, todayKey, timezone),
    ]);

    return {
      ...mine,
      month: { label: month.label, workingDays: workingDaysSoFar(todayKey, workDays, holidaysSoFar.map((h) => h.date)), ...mine.month },
      holidaysAhead: holidaysAhead.map((h) => ({ date: toKey(h.date), name: h.name, optional: h.optional })),
    };
  }

  /** Everything tied to the caller's own employee record; an account without one gets empty figures. */
  private async ownData(user: JwtPayload, todayKey: DayKey, timezone: string) {
    const employee = user.employeeId
      ? await this.prisma.employee.findFirst({ where: { id: user.employeeId, orgId: user.orgId }, select: { id: true, ...PROFILE_SELECT } })
      : null;
    if (!employee) return emptyOwnData();

    const employeeId = employee.id;
    const today = toDate(todayKey);
    const upcomingWhere = { employeeId, status: { in: ['PENDING' as const, 'APPROVED' as const] }, endDate: { gte: today } };
    const myTasks = { orgId: user.orgId, assigneeId: employeeId, ...PENDING_TASK };

    const [records, upcoming, upcomingTotal, leavePending, claimsPending, correctionsPending, open, overdue, dueThisWeek, payslip] =
      await Promise.all([
        // At most one row per day of the month.
        this.prisma.attendanceRecord.findMany({
          where: { employeeId, date: dayRange(monthOf(todayKey).first, todayKey) },
          select: { status: true, checkIn: true, hoursWorked: true },
        }),
        this.prisma.leaveRequest.findMany({
          where: upcomingWhere,
          select: { id: true, leaveType: true, startDate: true, endDate: true, days: true, status: true },
          orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
          take: UPCOMING_LEAVE_SHOWN,
        }),
        this.prisma.leaveRequest.count({ where: upcomingWhere }),
        this.prisma.leaveRequest.count({ where: { employeeId, status: 'PENDING' } }),
        this.prisma.claim.count({ where: { employeeId, status: 'PENDING' } }),
        this.prisma.attendanceCorrection.count({ where: { orgId: user.orgId, employeeId, status: 'PENDING' } }),
        this.prisma.task.count({ where: myTasks }),
        this.prisma.task.count({ where: { ...myTasks, ...dueBefore(todayKey) } }),
        this.prisma.task.count({ where: { ...myTasks, dueDate: dayRange(todayKey, addDays(todayKey, 6)) } }),
        // Draft runs can still change, so only a processed payslip is shown.
        this.prisma.payslip.findFirst({
          where: { employeeId, payrollRun: { orgId: user.orgId, status: 'PROCESSED' } },
          select: { grossPay: true, netPay: true, payrollRun: { select: { month: true, year: true } } },
          orderBy: [{ payrollRun: { year: 'desc' } }, { payrollRun: { month: 'desc' } }, { id: 'desc' }],
        }),
      ]);

    const counts = Object.fromEntries(MONTH_STATUSES.map((s) => [s, 0])) as Record<(typeof MONTH_STATUSES)[number], number>;
    for (const r of records) counts[r.status] += 1;
    const checkIns = records.flatMap((r) => (r.checkIn ? [r.checkIn] : []));

    return {
      profile: toProfile(employee, todayKey),
      month: {
        present: counts.PRESENT, late: counts.LATE, halfDay: counts.HALF_DAY, absent: counts.ABSENT,
        onLeave: counts.ON_LEAVE, remote: counts.REMOTE, onDuty: counts.ON_DUTY,
        hoursWorked: round1(records.reduce((sum, r) => sum + Number(r.hoursWorked ?? 0), 0)),
        avgCheckIn: averageClock(checkIns, timezone),
      },
      upcomingLeave: {
        items: upcoming.map((l) => ({
          id: l.id, leaveType: l.leaveType, startDate: toKey(l.startDate), endDate: toKey(l.endDate), days: Number(l.days), status: l.status,
        })),
        total: upcomingTotal,
      },
      myRequests: { leavePending, claimsPending, correctionsPending },
      tasks: { open, overdue, dueThisWeek },
      latestPayslip: payslip
        ? { month: payslip.payrollRun.month, year: payslip.payrollRun.year, gross: Number(payslip.grossPay), net: Number(payslip.netPay) }
        : null,
    };
  }
}

type ProfileRow = Prisma.EmployeeGetPayload<{ select: typeof PROFILE_SELECT }>;

function toProfile(employee: ProfileRow, todayKey: DayKey) {
  const schedule = employee.workSchedule;
  return {
    name: `${employee.firstName} ${employee.lastName}`.trim(),
    employeeCode: employee.employeeCode,
    title: employee.title,
    email: employee.email,
    phone: employee.phone,
    avatarUrl: employee.avatarUrl,
    employmentType: employee.employmentType,
    department: employee.department?.name ?? null,
    manager: employee.manager ? { name: `${employee.manager.firstName} ${employee.manager.lastName}`.trim(), title: employee.manager.title } : null,
    startDate: toKey(employee.startDate),
    tenureMonths: tenureMonths(toKey(employee.startDate), todayKey),
    schedule: schedule ? { name: schedule.name, start: schedule.startTime, end: schedule.endTime } : null,
    directReports: employee._count.reports,
  };
}

function emptyOwnData() {
  return {
    profile: null,
    month: { present: 0, late: 0, halfDay: 0, absent: 0, onLeave: 0, remote: 0, onDuty: 0, hoursWorked: 0, avgCheckIn: null },
    upcomingLeave: { items: [], total: 0 },
    myRequests: { leavePending: 0, claimsPending: 0, correctionsPending: 0 },
    tasks: { open: 0, overdue: 0, dueThisWeek: 0 },
    latestPayslip: null,
  };
}
