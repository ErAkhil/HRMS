import type { AttendanceStatus } from '@prisma/client';
import { addDays, toDate, toKey, type DayKey } from '../leave/leave-dates';
import type { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { zonedInstant } from '../attendance/attendance-time';
import {
  anniversaryKeys, attritionPct, averageDaysToHire, countByStatus, isWorkingDay, monthOf, nextAnniversary,
} from './dashboard.logic';

const EXITS_SHOWN = 5;
const ANNIVERSARIES_SHOWN = 6;
const ANNIVERSARY_WINDOW_DAYS = 30;
const HIRE_WINDOW_DAYS = 90;

export const TODAY_STATUSES = ['PRESENT', 'LATE', 'HALF_DAY', 'ON_LEAVE', 'REMOTE', 'ON_DUTY', 'ABSENT'] as const satisfies readonly AttendanceStatus[];
export type TodayCounts = Record<(typeof TODAY_STATUSES)[number], number>;

type Ctx = { user: JwtPayload; todayKey: DayKey; timezone: string; workDays: number[] };

/** Joiners, leavers and scheduled exits. Employee start and end dates are stored as UTC midnight of the day. */
export async function peopleSummary(prisma: PrismaService, { user, todayKey }: Ctx, active: number) {
  const month = monthOf(todayKey);
  const inMonth = { gte: toDate(month.first), lt: toDate(month.next) };
  const exitsWhere = { orgId: user.orgId, isActive: true, endDate: { gte: toDate(todayKey) } };
  const [joinedThisMonth, leftThisMonth, byType, exits, exitsScheduledTotal] = await Promise.all([
    prisma.employee.count({ where: { orgId: user.orgId, startDate: inMonth } }),
    prisma.employee.count({ where: { orgId: user.orgId, isActive: false, endDate: inMonth } }),
    prisma.employee.groupBy({ by: ['employmentType'], where: { orgId: user.orgId, isActive: true }, _count: { _all: true }, orderBy: { employmentType: 'asc' } }),
    prisma.employee.findMany({
      where: exitsWhere,
      select: { id: true, firstName: true, lastName: true, endDate: true, department: { select: { name: true } } },
      orderBy: [{ endDate: 'asc' }, { id: 'asc' }],
      take: EXITS_SHOWN,
    }),
    prisma.employee.count({ where: exitsWhere }),
  ]);
  return {
    active,
    joinedThisMonth,
    leftThisMonth,
    attritionPct: attritionPct(leftThisMonth, active),
    byType: byType.map((row) => ({ type: row.employmentType, count: row._count._all })),
    exitsScheduled: exits.map((e) => ({
      id: e.id, name: `${e.firstName} ${e.lastName}`.trim(), department: e.department?.name ?? null, endDate: e.endDate ? toKey(e.endDate) : '',
    })),
    exitsScheduledTotal,
  };
}

export async function todaySummary(prisma: PrismaService, { user, todayKey, workDays }: Ctx, counts: TodayCounts) {
  const [holidays, notClockedIn] = await Promise.all([
    prisma.holiday.findMany({ where: { orgId: user.orgId, optional: false, date: toDate(todayKey) }, select: { date: true } }),
    prisma.employee.count({ where: { orgId: user.orgId, isActive: true, attendance: { none: { date: toDate(todayKey) } } } }),
  ]);
  const working = isWorkingDay(todayKey, workDays, holidays.map((h) => h.date));
  return {
    isWorkingDay: working,
    present: counts.PRESENT, late: counts.LATE, halfDay: counts.HALF_DAY, onLeave: counts.ON_LEAVE,
    remote: counts.REMOTE, onDuty: counts.ON_DUTY, absent: counts.ABSENT,
    notClockedIn: working ? notClockedIn : 0,
  };
}

export async function approvalsSummary(prisma: PrismaService, { user }: Ctx, leave: number, reviews: number) {
  const [corrections, claims] = await Promise.all([
    prisma.attendanceCorrection.count({ where: { orgId: user.orgId, status: 'PENDING', employee: { isActive: true } } }),
    prisma.claim.count({ where: { employee: { orgId: user.orgId, isActive: true }, status: 'PENDING' } }),
  ]);
  return { leave, corrections, claims, reviews, total: leave + corrections + claims + reviews };
}

export async function payrollSummary(prisma: PrismaService, { user, todayKey }: Ctx) {
  const { month, year } = monthOf(todayKey);
  const run = await prisma.payrollRun.findUnique({
    where: { orgId_month_year: { orgId: user.orgId, month, year } },
    select: { status: true, totalGross: true, totalNet: true, _count: { select: { payslips: true } } },
  });
  return run
    ? { month, year, status: run.status as string, totalGross: Number(run.totalGross), totalNet: Number(run.totalNet), payslips: run._count.payslips }
    : { month, year, status: 'NOT_STARTED', totalGross: 0, totalNet: 0, payslips: 0 };
}

/**
 * Candidates have no hire date; the stage is the only thing the app changes after creation,
 * so a hired candidate's updatedAt is when they were marked hired.
 */
export async function hiringSummary(prisma: PrismaService, { user, todayKey, timezone }: Ctx, openJobs: number) {
  const monthStart = zonedInstant(monthOf(todayKey).first, 0, timezone);
  const windowStart = zonedInstant(addDays(todayKey, -HIRE_WINDOW_DAYS), 0, timezone);
  const [candidatesActive, hiredThisMonth, recentHires] = await Promise.all([
    prisma.candidate.count({ where: { job: { orgId: user.orgId, isActive: true }, stage: { notIn: ['HIRED', 'REJECTED'] } } }),
    prisma.candidate.count({ where: { job: { orgId: user.orgId }, stage: 'HIRED', updatedAt: { gte: monthStart } } }),
    prisma.candidate.findMany({
      where: { job: { orgId: user.orgId }, stage: 'HIRED', updatedAt: { gte: windowStart } },
      select: { appliedAt: true, updatedAt: true },
    }),
  ]);
  return {
    openJobs,
    candidatesActive,
    hiredThisMonth,
    avgDaysToHire: averageDaysToHire(recentHires.map((c) => ({ appliedAt: c.appliedAt, hiredAt: c.updatedAt }))),
  };
}

/** Matched by month and day in the database, so only people with an anniversary in the window are read. */
export async function upcomingAnniversaries(prisma: PrismaService, { user, todayKey }: Ctx) {
  const keys = anniversaryKeys(todayKey, ANNIVERSARY_WINDOW_DAYS);
  const rows = await prisma.$queryRaw<{ id: string; firstName: string; lastName: string; startDate: Date }[]>`
    SELECT id, "firstName", "lastName", "startDate"
    FROM employees
    WHERE "orgId" = ${user.orgId} AND "isActive" = true
      AND "startDate" < ${toDate(todayKey)}
      AND to_char("startDate", 'MM-DD') = ANY(${keys})`;
  return rows
    .map((r) => ({ id: r.id, name: `${r.firstName} ${r.lastName}`.trim(), ...nextAnniversary(toKey(r.startDate), todayKey) }))
    .filter((a) => a.years >= 1 && a.date <= addDays(todayKey, ANNIVERSARY_WINDOW_DAYS))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .slice(0, ANNIVERSARIES_SHOWN);
}

export const todayCounts = (rows: readonly { status: AttendanceStatus; _count: number }[]): TodayCounts =>
  countByStatus(rows, TODAY_STATUSES);
