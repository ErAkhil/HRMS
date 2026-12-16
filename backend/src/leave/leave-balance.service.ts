import { Injectable, NotFoundException } from '@nestjs/common';
import type { LeaveType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LEAVE_TYPES } from './leave-policy.defaults';
import { carryForward, entitlementFor } from './leave-entitlement';
import { LeaveSettingsService, type LeaveOrgContext } from './leave-settings.service';
import { todayIn, toKey, type DayKey } from './leave-dates';
import { matchCompOffs } from './comp-off.logic';

type Db = PrismaService | Prisma.TransactionClient;

export type LeaveBalance = {
  leaveType: LeaveType;
  label: string;
  year: number;
  unlimited: boolean;
  paid: boolean;
  requiresApproval: boolean;
  /** Credited so far plus carry-forward; null when unlimited. */
  allowance: number | null;
  /** The whole year's allowance plus carry-forward; null when unlimited. */
  yearAllowance: number | null;
  carried: number;
  used: number;
  pending: number;
  remaining: number | null;
  nextCredit: { date: string; amount: number } | null;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

@Injectable()
export class LeaveBalanceService {
  constructor(private readonly prisma: PrismaService, private readonly settings: LeaveSettingsService) {}

  async forEmployee(employeeId: string, orgId: string, year: number, opts: { db?: Db; ctx?: LeaveOrgContext; includeInactive?: boolean } = {}) {
    const db = opts.db ?? this.prisma;
    const ctx = opts.ctx ?? (await this.settings.context(orgId));
    const employee = await db.employee.findFirst({ where: { id: employeeId, orgId }, select: { startDate: true } });
    if (!employee) throw new NotFoundException('Employee not found');

    // Bucketed by the year the leave starts in; requests can't span years.
    const live = { employeeId, status: { in: ['PENDING' as const, 'APPROVED' as const] } };
    const [thisYear, prev] = await Promise.all([
      db.leaveRequest.groupBy({
        by: ['leaveType', 'status'],
        where: { ...live, startDate: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } },
        _sum: { days: true },
        orderBy: { leaveType: 'asc' },
      }),
      db.leaveRequest.groupBy({
        by: ['leaveType'],
        where: { ...live, startDate: { gte: new Date(Date.UTC(year - 1, 0, 1)), lt: new Date(Date.UTC(year, 0, 1)) } },
        _sum: { days: true },
        orderBy: { leaveType: 'asc' },
      }),
    ]);
    const sumOf = (type: LeaveType, status: 'PENDING' | 'APPROVED') =>
      Number(thisYear.find((r) => r.leaveType === type && r.status === status)?._sum.days ?? 0);
    const prevOf = (type: LeaveType) => Number(prev.find((r) => r.leaveType === type)?._sum.days ?? 0);

    const hireDate = toKey(employee.startDate);
    const today = todayIn(ctx.timezone);
    const hireYear = Number(hireDate.slice(0, 4));

    const compOff = ctx.policies.COMP_OFF.active || opts.includeInactive ? await this.compOffState(employeeId, today, db) : null;

    return LEAVE_TYPES
      .filter((t) => opts.includeInactive || ctx.policies[t].active)
      .map((type): LeaveBalance => {
        const policy = ctx.policies[type];
        const used = sumOf(type, 'APPROVED');
        const pending = sumOf(type, 'PENDING');
        const base = { leaveType: type, label: policy.label, year, unlimited: policy.unlimited, paid: policy.paid, requiresApproval: policy.requiresApproval, used, pending };
        if (type === 'COMP_OFF') {
          const c = compOff ?? { remaining: 0, used: 0, pending: 0 };
          const earned = round1(c.remaining + c.used + c.pending);
          return { ...base, used: c.used, pending: c.pending, allowance: earned, yearAllowance: earned, carried: 0, remaining: c.remaining, nextCredit: null };
        }
        if (policy.unlimited) {
          return { ...base, allowance: null, yearAllowance: null, carried: 0, remaining: null, nextCredit: null };
        }

        const ent = entitlementFor(policy, { year, hireDate, today, advanced: ctx.advanced });
        const carried = ctx.advanced && hireYear < year
          ? carryForward(policy.carryForwardMax, entitlementFor(policy, { year: year - 1, hireDate, today, advanced: true }).full, prevOf(type))
          : 0;
        const allowance = round1(ent.earned + carried);
        return {
          ...base,
          allowance,
          yearAllowance: round1(ent.full + carried),
          carried,
          remaining: round1(allowance - used - pending),
          nextCredit: ent.nextCredit,
        };
      });
  }

  private async compOffRows(employeeId: string, db: Db) {
    const [credits, requests] = await Promise.all([
      db.compOff.findMany({ where: { employeeId, revoked: false }, select: { date: true, days: true, expiresOn: true } }),
      db.leaveRequest.findMany({
        where: { employeeId, leaveType: 'COMP_OFF', status: { in: ['PENDING', 'APPROVED'] } },
        select: { startDate: true, days: true, status: true },
      }),
    ]);
    return {
      credits: credits.map((c) => ({ date: toKey(c.date), days: Number(c.days), expiresOn: c.expiresOn ? toKey(c.expiresOn) : null })),
      requests: requests.map((r) => ({ startDate: toKey(r.startDate), days: Number(r.days), status: r.status })),
    };
  }

  /** Comp-off isn't bucketed by year: credits stay valid until they expire. */
  private async compOffState(employeeId: string, today: DayKey, db: Db) {
    const { credits, requests } = await this.compOffRows(employeeId, db);
    const sum = (status: string) => round1(requests.filter((r) => r.status === status).reduce((t, r) => t + r.days, 0));
    return { remaining: matchCompOffs(credits, requests, today).remaining, used: sum('APPROVED'), pending: sum('PENDING') };
  }

  /** Whether one more comp-off request can be paid for by credits earned before it and still valid on its start date. */
  async compOffCovers(employeeId: string, startDate: DayKey, days: number, today: DayKey, db: Db = this.prisma) {
    const { credits, requests } = await this.compOffRows(employeeId, db);
    const before = matchCompOffs(credits, requests, today);
    const after = matchCompOffs(credits, [...requests, { startDate, days }], today);
    return { ok: after.unmatched <= before.unmatched, remaining: before.remaining };
  }
}
