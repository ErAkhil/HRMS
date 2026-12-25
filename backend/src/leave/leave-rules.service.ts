import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { HalfDayPeriod, LeaveType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { addDays, isDayKey, leaveDays, todayIn, toDate, toKey, yearOf, type DayKey } from './leave-dates';
import { isRemote, type EffectivePolicy } from './leave-policy.defaults';
import { LeaveBalanceService } from './leave-balance.service';
import type { LeaveOrgContext } from './leave-settings.service';
import { blocksWorkedDays, employmentProblem, workedDayMessage } from './leave-guards.logic';
import { storedDay } from '../attendance/settle-window.logic';

type Db = PrismaService | Prisma.TransactionClient;

export type LeaveDraft = {
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  halfDay?: boolean;
  halfDayPeriod?: HalfDayPeriod | null;
};

export type EvaluatedLeave = {
  start: DayKey;
  end: DayKey;
  days: number;
  halfDay: boolean;
  halfDayPeriod: HalfDayPeriod | null;
  policy: EffectivePolicy;
  /** Balance left after this request; null for unlimited types. */
  remainingAfter: number | null;
};

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

@Injectable()
export class LeaveRulesService {
  constructor(private readonly prisma: PrismaService, private readonly balances: LeaveBalanceService) {}

  /** Working days the range uses: org work week minus (non-optional) holidays; a half day is 0.5. */
  async countDays(orgId: string, start: DayKey, end: DayKey, halfDay: boolean, workDays: number[], db: Db = this.prisma) {
    const holidays = await db.holiday.findMany({
      where: { orgId, optional: false, date: { gte: toDate(start), lte: toDate(end) } },
      select: { date: true },
    });
    return leaveDays(start, end, halfDay, workDays, new Set(holidays.map((h) => toKey(h.date))));
  }

  /**
   * Validates a self-service request and computes its day count. Throws a user-facing 400/409 on any rule
   * violation. Pass the transaction client when the caller holds the per-employee booking lock.
   */
  async evaluate(draft: LeaveDraft, employeeId: string, orgId: string, ctx: LeaveOrgContext, db: Db = this.prisma): Promise<EvaluatedLeave> {
    const { leaveType: type, startDate: start, endDate: end } = draft;
    if (!isDayKey(start) || !isDayKey(end)) throw new BadRequestException('Dates must be valid calendar days (YYYY-MM-DD)');
    if (end < start) throw new BadRequestException('End date cannot be before start date');
    if (yearOf(start) !== yearOf(end)) throw new BadRequestException('Leave must start and end in the same year. Split it into two requests.');

    const policy = ctx.policies[type];
    if (!policy.active) throw new BadRequestException(`${policy.label} is not available in your organization`);

    const halfDay = draft.halfDay === true;
    const halfDayPeriod = halfDay ? draft.halfDayPeriod ?? null : null;
    if (halfDay) {
      if (start !== end) throw new BadRequestException('A half day must start and end on the same date');
      if (!halfDayPeriod) throw new BadRequestException('Choose the first or second half of the day');
      if (isRemote(type) || type === 'RESTRICTED_HOLIDAY') throw new BadRequestException(`${policy.label} can't be taken as a half day`);
    }

    const today = todayIn(ctx.timezone);
    const earliest = addDays(today, -ctx.leaveBackdateDays);
    const yearEnd = `${yearOf(today)}-12-31`;
    const ahead = addDays(today, ctx.leaveAheadDays);
    const latest = ahead > yearEnd ? ahead : yearEnd;
    if (start < earliest) throw new BadRequestException(`Leave can't start more than ${ctx.leaveBackdateDays} days in the past. Ask HR to record older leave.`);
    if (end > latest) throw new BadRequestException(`Leave can be booked up to ${latest}`);
    if (isRemote(type) && start < today) throw new BadRequestException("Work from home can't be requested for past days");

    const employee = await db.employee.findFirst({ where: { id: employeeId, orgId }, select: { startDate: true, endDate: true } });
    if (!employee) throw new NotFoundException('Employee not found');
    const outside = employmentProblem(start, end, storedDay(employee.startDate, ctx.timezone), employee.endDate ? storedDay(employee.endDate, ctx.timezone) : null);
    if (outside) throw new BadRequestException(outside);

    if (type === 'RESTRICTED_HOLIDAY') {
      if (start !== end) throw new BadRequestException('A restricted holiday is a single day');
      const holiday = await db.holiday.findUnique({ where: { orgId_date: { orgId, date: toDate(start) } } });
      if (!holiday?.optional) throw new BadRequestException('Restricted holidays can only be taken on an optional holiday in the holiday calendar');
    }

    const days = await this.countDays(orgId, start, end, halfDay, ctx.workDays, db);
    if (days === 0) {
      throw new BadRequestException(isRemote(type)
        ? 'The selected dates are not working days'
        : 'The selected dates have no working days — they fall on weekends or holidays');
    }

    await this.assertNoOverlap(employeeId, start, end, halfDayPeriod, db);
    if (blocksWorkedDays(type, halfDay)) {
      const worked = await this.firstWorkedDay(employeeId, start, end, db);
      if (worked) throw new BadRequestException(workedDayMessage(worked, true));
    }

    let remainingAfter: number | null = null;
    if (type === 'COMP_OFF') {
      const cover = await this.balances.compOffCovers(employeeId, start, days, today, db);
      if (!cover.ok) {
        throw new BadRequestException(`Not enough comp-off for ${start}: ${fmt(cover.remaining)} day(s) available. A comp-off can only be used after the day it was earned and before it expires.`);
      }
      remainingAfter = Math.max(0, Math.round((cover.remaining - days) * 10) / 10);
    } else if (!policy.unlimited) {
      const balance = (await this.balances.forEmployee(employeeId, orgId, yearOf(start), { db, ctx, includeInactive: true }))
        .find((b) => b.leaveType === type);
      const remaining = balance?.remaining ?? 0;
      if (days > remaining) {
        const next = balance?.nextCredit ? ` ${fmt(balance.nextCredit.amount)} more day(s) are credited on ${balance.nextCredit.date}.` : '';
        throw new BadRequestException(`Not enough ${policy.label} balance: ${fmt(remaining)} day(s) left, this request needs ${fmt(days)}.${next}`);
      }
      remainingAfter = Math.round((remaining - days) * 10) / 10;
    }

    return { start, end, days, halfDay, halfDayPeriod, policy, remainingAfter };
  }

  /** The first day in the range the person clocked in, if any. */
  async firstWorkedDay(employeeId: string, start: DayKey, end: DayKey, db: Db = this.prisma): Promise<DayKey | null> {
    const row = await db.attendanceRecord.findFirst({
      where: { employeeId, checkIn: { not: null }, date: { gte: toDate(start), lte: toDate(end) } },
      orderBy: { date: 'asc' },
      select: { date: true },
    });
    return row ? toKey(row.date) : null;
  }

  /** Any live request touching the range conflicts, except two halves of the same day. */
  private async assertNoOverlap(employeeId: string, start: DayKey, end: DayKey, halfDayPeriod: HalfDayPeriod | null, db: Db) {
    const clashes = await db.leaveRequest.findMany({
      where: { employeeId, status: { in: ['PENDING', 'APPROVED'] }, startDate: { lte: toDate(end) }, endDate: { gte: toDate(start) } },
      select: { halfDay: true, halfDayPeriod: true },
    });
    const blocking = clashes.filter((c) => !(halfDayPeriod && c.halfDay && c.halfDayPeriod && c.halfDayPeriod !== halfDayPeriod));
    if (blocking.length) throw new ConflictException('You already have a leave or work-from-home request covering these dates');
  }
}
