import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { addDays, eachDay, toDate, toKey, todayIn, weekday, type DayKey } from '../leave/leave-dates';
import { AttendanceContextService } from './attendance-context.service';
import { expectedDay, workedMinutes } from './attendance-status.logic';
import { PAYROLL_COLUMNS, csvLine, summarize, type PayrollDay, type PayrollLeave } from './payroll-export.logic';

const SCHEDULE = { select: { name: true, startTime: true, endTime: true, breakMinutes: true, lateGraceMinutes: true, earlyGraceMinutes: true } } as const;

@Injectable()
export class PayrollExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly context: AttendanceContextService,
    private readonly audit: AuditService,
  ) {}

  async monthly(month: number, year: number, user: JwtPayload, ip: string) {
    const ctx = await this.context.forOrg(user.orgId);
    const first = `${year}-${String(month).padStart(2, '0')}-01`;
    const last = addDays(month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`, -1);
    const today = todayIn(ctx.timezone);
    if (first > today) throw new BadRequestException('Choose a month that has already started');
    // A month in progress is counted up to today, so present and absent days line up with working days.
    const until = last < today ? last : today;

    const [employees, holidays, fallback] = await Promise.all([
      this.prisma.employee.findMany({
        where: { orgId: user.orgId, startDate: { lte: toDate(until) }, OR: [{ isActive: true }, { endDate: { gte: toDate(first) } }] },
        select: {
          id: true, employeeCode: true, firstName: true, lastName: true, title: true, startDate: true, endDate: true,
          department: { select: { name: true } }, workSchedule: SCHEDULE,
          attendance: { where: { date: { gte: toDate(first), lte: toDate(until) } } },
          leaveRequests: {
            where: { status: 'APPROVED', leaveType: { not: 'WORK_FROM_HOME' }, startDate: { lte: toDate(until) }, endDate: { gte: toDate(first) } },
            select: { leaveType: true, startDate: true, endDate: true, halfDay: true, halfDayPeriod: true },
          },
          compOffs: { where: { revoked: false, date: { gte: toDate(first), lte: toDate(until) } }, select: { days: true } },
        },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      }),
      this.prisma.holiday.findMany({ where: { orgId: user.orgId, optional: false, date: { gte: toDate(first), lte: toDate(until) } }, select: { date: true } }),
      this.context.defaultSchedule(user.orgId),
    ]);
    const closed = new Set(holidays.map((h) => toKey(h.date)));

    const lines = [csvLine(['Employee code', 'Name', 'Department', 'Title', ...PAYROLL_COLUMNS.map(([, label]) => label)])];
    for (const e of employees) {
      const from = toKey(e.startDate) > first ? toKey(e.startDate) : first;
      const to = e.endDate && toKey(e.endDate) < until ? toKey(e.endDate) : until;
      const workingDays: DayKey[] = [];
      for (const day of eachDay(from, to)) if (ctx.workDays.includes(weekday(day)) && !closed.has(day)) workingDays.push(day);

      const leave = new Map<DayKey, PayrollLeave>();
      for (const l of e.leaveRequests) {
        for (const day of eachDay(toKey(l.startDate), toKey(l.endDate))) {
          const cur = leave.get(day) ?? { paid: 0, unpaid: 0, halfOff: null };
          const share = l.halfDay ? 0.5 : 1;
          if (l.leaveType === 'UNPAID') cur.unpaid = Math.min(1, cur.unpaid + share);
          else cur.paid = Math.min(1 - cur.unpaid, cur.paid + share);
          cur.halfOff = l.halfDay && cur.paid + cur.unpaid < 1 ? l.halfDayPeriod : null;
          leave.set(day, cur);
        }
      }
      const rule = e.workSchedule ?? fallback;
      const days: PayrollDay[] = e.attendance.filter((r) => toKey(r.date) >= from && toKey(r.date) <= to).map((r) => ({
        day: toKey(r.date),
        status: r.status,
        worked: r.checkIn && r.checkOut ? workedMinutes(r.checkIn, r.checkOut, r.breakMinutes + r.idleMinutes) : null,
        breakMinutes: r.breakMinutes,
        idleMinutes: r.idleMinutes,
        lateMinutes: r.lateMinutes ?? 0,
        earlyMinutes: r.earlyMinutes ?? 0,
        overBreakMinutes: r.overBreakMinutes ?? 0,
        regularized: r.regularized,
        autoClockedOut: r.autoClockedOut,
      }));
      const s = summarize({
        workingDays,
        days,
        leave,
        target: (halfOff) => expectedDay(rule, halfOff).target,
        compOffDays: e.compOffs.reduce((n, c) => n + Number(c.days), 0),
      });
      lines.push(csvLine([e.employeeCode, `${e.firstName} ${e.lastName}`, e.department?.name ?? '', e.title, ...PAYROLL_COLUMNS.map(([key]) => s[key])]));
    }

    await this.audit.log(user, {
      action: 'attendance.payroll_exported',
      resource: 'Payroll export',
      details: `${first.slice(0, 7)} · ${employees.length} employee(s)`,
      ipAddress: ip,
    });
    // BOM so Excel opens the file as UTF-8 (names with accents).
    return { filename: `payroll-${first.slice(0, 7)}.csv`, csv: '﻿' + lines.join('\r\n') + '\r\n', employees: employees.length, until };
  }
}
