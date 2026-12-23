import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { AttendanceRecord, IdlePeriod, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { JwtPayload } from '../../auth/types/jwt-payload.type';
import { addDays, isDayKey, toDate, toKey, todayIn } from '../../leave/leave-dates';
import { AttendanceContextService, type AttendanceOrgContext } from '../attendance-context.service';
import { checkOutStatus, workedMinutes } from '../attendance-status.logic';
import { CompOffService } from '../comp-off.service';
import { IdleAlertsService } from './idle-alerts.service';
import {
  MAX_BEAT_GAP_MS, answerProblem, clipToSession, isDeducted, minutesOf, overlaps, remainder, totals, type Span,
} from './idle.logic';
import type { IdleAnswerDto, IdleSpanDto } from './dto/idle.dto';

export const periodView = (p: IdlePeriod) => ({
  id: p.id,
  start: p.start.toISOString(),
  end: p.end.toISOString(),
  minutes: p.minutes,
  category: p.category,
  reason: p.reason,
  deducted: p.deducted,
  source: p.source,
});

const spanView = (s: Span) => ({ start: s.start.toISOString(), end: s.end.toISOString(), minutes: minutesOf(s) });

@Injectable()
export class IdleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly context: AttendanceContextService,
    private readonly alerts: IdleAlertsService,
    private readonly compOffs: CompOffService,
  ) {}

  async config(user: JwtPayload) {
    const [org, me, emp] = await Promise.all([
      this.prisma.organization.findUniqueOrThrow({ where: { id: user.orgId }, select: { idleMinutes: true, idleAlertMinutes: true } }),
      this.prisma.user.findUnique({ where: { id: user.sub }, select: { idleNoticeAckAt: true } }),
      user.employeeId ? this.prisma.employee.findFirst({ where: { id: user.employeeId, orgId: user.orgId }, select: { idleExempt: true } }) : null,
    ]);
    const exempt = !emp || emp.idleExempt;
    return {
      enabled: org.idleMinutes > 0 && !exempt,
      idleMinutes: org.idleMinutes,
      idleAlertMinutes: org.idleAlertMinutes,
      noticeAcknowledged: !!me?.idleNoticeAckAt,
      exempt,
    };
  }

  async acknowledge(user: JwtPayload) {
    await this.prisma.user.update({ where: { id: user.sub }, data: { idleNoticeAckAt: new Date() } });
    return { ok: true };
  }

  /** Tracking applies only to an enabled, acknowledged, non-exempt user. */
  private async active(user: JwtPayload) {
    const c = await this.config(user);
    return c.enabled && c.noticeAcknowledged && user.employeeId ? { employeeId: user.employeeId, idleMinutes: c.idleMinutes } : null;
  }

  private answered(recordId: string) {
    return this.prisma.idlePeriod.findMany({ where: { recordId }, select: { start: true, end: true } });
  }

  async heartbeat(user: JwtPayload) {
    const on = await this.active(user);
    if (!on) return { gap: null };
    const ctx = await this.context.forOrg(user.orgId);
    const now = new Date();
    const { record } = await this.context.currentDay(on.employeeId, ctx, now);
    if (!record?.checkIn || record.checkOut) return { gap: null };
    const previous = record.lastBeatAt;
    // Conditional on the previous beat, so when several tabs beat at once only one of them reports the gap.
    const { count } = await this.prisma.attendanceRecord.updateMany({ where: { id: record.id, lastBeatAt: previous }, data: { lastBeatAt: now } });
    if (!count || !previous || record.breakStartedAt || now.getTime() - previous.getTime() <= MAX_BEAT_GAP_MS) return { gap: null };
    const clipped = clipToSession({ start: previous, end: now }, { ...record, checkIn: record.checkIn }, now);
    const left = clipped && remainder(clipped, await this.answered(record.id));
    return { gap: left && minutesOf(left) >= on.idleMinutes ? spanView(left) : null };
  }

  /** The session (today's, or last night's still open) that contains a span. */
  private async sessionFor(employeeId: string, span: Span, timezone: string) {
    const today = todayIn(timezone);
    return this.prisma.attendanceRecord.findFirst({
      where: {
        employeeId,
        date: { gte: toDate(addDays(today, -1)), lte: toDate(today) },
        checkIn: { not: null, lt: span.end },
        OR: [{ checkOut: null }, { checkOut: { gt: span.start } }],
      },
      orderBy: { date: 'desc' },
    });
  }

  async check(user: JwtPayload, dto: IdleSpanDto) {
    const on = await this.active(user);
    if (!on) return null;
    const ctx = await this.context.forOrg(user.orgId);
    const now = new Date();
    const span = { start: new Date(dto.start), end: new Date(dto.end) };
    const record = await this.sessionFor(on.employeeId, span, ctx.timezone);
    if (!record?.checkIn) return null;
    const clipped = clipToSession(span, { ...record, checkIn: record.checkIn }, now);
    const left = clipped && remainder(clipped, await this.answered(record.id));
    return left && minutesOf(left) >= on.idleMinutes ? spanView(left) : null;
  }

  async answer(user: JwtPayload, dto: IdleAnswerDto) {
    const on = await this.active(user);
    if (!on) throw new BadRequestException('Idle tracking is off for you');
    const reason = dto.reason?.trim() || null;
    if (dto.category === 'OTHER' && (reason?.length ?? 0) < 3) throw new BadRequestException('Say briefly where you were');
    const now = new Date();
    const asked = { start: new Date(dto.start), end: new Date(dto.end) };
    const problem = answerProblem(asked, now);
    if (problem) throw new BadRequestException(problem);
    const ctx = await this.context.forOrg(user.orgId);
    const record = await this.sessionFor(on.employeeId, asked, ctx.timezone);
    if (!record?.checkIn) throw new BadRequestException('You were not clocked in then');
    const span = clipToSession(asked, { ...record, checkIn: record.checkIn }, now);
    if (!span || minutesOf(span) < 1) throw new BadRequestException('You were not clocked in then');
    const deducted = isDeducted(dto.category);
    const minutes = minutesOf(span);
    const halfDayLeave = (await this.context.approvedLeaveOn(on.employeeId, toKey(record.date))).halfOff !== null;

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'idle:' + record.id}))`;
      const existing = await tx.idlePeriod.findMany({ where: { recordId: record.id }, select: { start: true, end: true } });
      if (existing.some((e) => overlaps(e, span))) throw new ConflictException('Already answered');
      const row = await tx.idlePeriod.create({
        data: {
          orgId: user.orgId, employeeId: on.employeeId, recordId: record.id, date: record.date,
          start: span.start, end: span.end, minutes, category: dto.category, reason, deducted, source: dto.source,
        },
      });
      if (deducted) {
        const updated = await tx.attendanceRecord.update({ where: { id: record.id }, data: { idleMinutes: { increment: minutes } } });
        if (updated.checkOut) await this.rework(tx, updated, ctx, halfDayLeave);
      }
      return row;
    });
    await this.alerts.evaluate(user.orgId, on.employeeId, toKey(record.date));
    return { id: created.id, minutes, deducted };
  }

  /** An answer after clock-out changes a closed day: worked hours, a half-day status and any comp-off follow it. */
  private async rework(tx: Prisma.TransactionClient, r: AttendanceRecord, ctx: AttendanceOrgContext, halfDayLeave: boolean) {
    if (!r.checkIn || !r.checkOut) return;
    const day = toKey(r.date);
    const worked = workedMinutes(r.checkIn, r.checkOut, r.breakMinutes + r.idleMinutes);
    await tx.attendanceRecord.update({
      where: { id: r.id },
      data: { hoursWorked: Math.round((worked / 60) * 100) / 100, status: checkOutStatus({ current: r.status, worked, minHours: ctx.minHours, halfDayLeave }) },
    });
    await this.compOffs.syncDay(ctx, r.employeeId, day, tx);
  }

  async mine(user: JwtPayload, date?: string) {
    if (!user.employeeId) return { periods: [], deductedMinutes: 0, workMinutes: 0, skippedMinutes: 0 };
    if (date !== undefined && !isDayKey(date)) throw new BadRequestException('Choose a valid date');
    const day = date ?? (await this.context.currentDay(user.employeeId, await this.context.forOrg(user.orgId))).day;
    const periods = await this.prisma.idlePeriod.findMany({ where: { employeeId: user.employeeId, orgId: user.orgId, date: toDate(day) }, orderBy: { start: 'asc' } });
    return { periods: periods.map(periodView), ...totals(periods) };
  }
}
