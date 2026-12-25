import { Injectable, NotFoundException } from '@nestjs/common';
import type { HalfDayPeriod, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PlanService } from '../plan/plan.service';
import { addDays, toDate, todayIn, weekday, type DayKey } from '../leave/leave-dates';
import { DEFAULT_SCHEDULE, type ScheduleRule } from './attendance-status.logic';
import { isOvernight, shiftDay } from './shift-day.logic';

export type AttendanceOrgContext = {
  orgId: string;
  timezone: string;
  workDays: number[];
  minHours: number;
  requireLocation: boolean;
  /** PRO: punctuality flags, corrections, comp-off, On Duty. */
  advanced: boolean;
  compOff: { fullDayMinutes: number; halfDayMinutes: number; validDays: number };
};

export type ApprovedLeaveOnDay = { fullDayOff: boolean; halfOff: HalfDayPeriod | null; remote: boolean };

export const SCHEDULE_FIELDS = { name: true, startTime: true, endTime: true, breakMinutes: true, lateGraceMinutes: true, earlyGraceMinutes: true } as const;

@Injectable()
export class AttendanceContextService {
  constructor(private readonly prisma: PrismaService, private readonly plans: PlanService) {}

  async forOrg(orgId: string): Promise<AttendanceOrgContext> {
    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
      select: {
        timezone: true, workDays: true, attendanceMinHours: true, attendanceRequireLocation: true,
        compOffFullDayMinutes: true, compOffHalfDayMinutes: true, compOffValidDays: true,
      },
    });
    if (!org) throw new NotFoundException('Organization not found');
    return {
      orgId,
      timezone: org.timezone,
      workDays: org.workDays,
      minHours: Number(org.attendanceMinHours),
      requireLocation: org.attendanceRequireLocation,
      advanced: await this.plans.hasPlan(orgId, 'PRO'),
      compOff: { fullDayMinutes: org.compOffFullDayMinutes, halfDayMinutes: org.compOffHalfDayMinutes, validDays: org.compOffValidDays },
    };
  }

  async defaultSchedule(orgId: string): Promise<ScheduleRule> {
    const row = await this.prisma.workSchedule.findFirst({ where: { orgId, isDefault: true }, select: SCHEDULE_FIELDS });
    return row ?? DEFAULT_SCHEDULE;
  }

  async scheduleFor(employeeId: string, orgId: string): Promise<ScheduleRule> {
    const emp = await this.prisma.employee.findFirst({
      where: { id: employeeId, orgId },
      select: { workSchedule: { select: SCHEDULE_FIELDS } },
    });
    return emp?.workSchedule ?? this.defaultSchedule(orgId);
  }

  async hasOvernightSchedule(orgId: string) {
    const rows = await this.prisma.workSchedule.findMany({ where: { orgId }, select: { startTime: true, endTime: true } });
    return rows.some(isOvernight);
  }

  /** The person's current attendance day and its record; after midnight an overnight shift is still on yesterday's. */
  async currentDay(employeeId: string, ctx: AttendanceOrgContext, now = new Date()) {
    const recordOn = (day: DayKey) =>
      this.prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId, date: toDate(day) } } });
    const schedule = await this.scheduleFor(employeeId, ctx.orgId);
    const today = todayIn(ctx.timezone, now);
    const previous = isOvernight(schedule) ? await recordOn(addDays(today, -1)) : null;
    const day = shiftDay(schedule, now, ctx.timezone, previous);
    return { day, schedule, record: day === today ? await recordOn(today) : previous };
  }

  /** On the org's work week and not a (non-optional) holiday. */
  async isWorkingDay(ctx: AttendanceOrgContext, day: DayKey, db: Prisma.TransactionClient = this.prisma) {
    if (!ctx.workDays.includes(weekday(day))) return false;
    const holiday = await db.holiday.findUnique({ where: { orgId_date: { orgId: ctx.orgId, date: toDate(day) } }, select: { optional: true } });
    return !holiday || holiday.optional;
  }

  async approvedLeaveOn(employeeId: string, day: DayKey, db: Prisma.TransactionClient = this.prisma): Promise<ApprovedLeaveOnDay> {
    const date = toDate(day);
    const rows = await db.leaveRequest.findMany({
      where: { employeeId, status: 'APPROVED', startDate: { lte: date }, endDate: { gte: date } },
      select: { leaveType: true, halfDay: true, halfDayPeriod: true },
    });
    const timeOff = rows.filter((r) => r.leaveType !== 'WORK_FROM_HOME');
    const halves = new Set(timeOff.filter((r) => r.halfDay).map((r) => r.halfDayPeriod));
    return {
      // Two approved halves add up to the whole day.
      fullDayOff: timeOff.some((r) => !r.halfDay) || halves.size === 2,
      halfOff: halves.size === 1 ? [...halves][0] ?? null : null,
      remote: rows.some((r) => r.leaveType === 'WORK_FROM_HOME'),
    };
  }
}
