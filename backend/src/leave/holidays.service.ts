import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { recountLeave, type GrownLeave } from './leave-recount';
import { isDayKey, toDate, toKey, type DayKey } from './leave-dates';
import type { CreateHolidayDto, UpdateHolidayDto } from './dto/holiday.dto';
import { LeaveBalanceService } from './leave-balance.service';
import { LeaveSettingsService } from './leave-settings.service';
import { AUTO_ABSENCE_NOTES } from '../attendance/absence-notes';
import { lockLeaveOf } from './leave-attendance.service';

const serialize = (h: { id: string; date: Date; name: string; optional: boolean }) => ({
  id: h.id, date: toKey(h.date), name: h.name, optional: h.optional,
});

const keptNote = (kept: number, date: Date) => kept
  ? `${kept} absence(s) on ${toKey(date)} were recorded without a note, so they were kept in case HR set them. Remove any the holiday should excuse.`
  : null;

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

type Tx = Prisma.TransactionClient;
type Saved = { date: Date; optional: boolean };

@Injectable()
export class HolidaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly balances: LeaveBalanceService,
    private readonly settings: LeaveSettingsService,
  ) {}

  async list(orgId: string, year: number) {
    const rows = await this.prisma.holiday.findMany({
      where: { orgId, date: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } },
      orderBy: { date: 'asc' },
    });
    return rows.map(serialize);
  }

  async create(dto: CreateHolidayDto, user: JwtPayload, ip: string) {
    if (!isDayKey(dto.date)) throw new BadRequestException('Invalid date');
    const { saved: h, kept } = await this.write(user, [dto.date], (tx) =>
      tx.holiday.create({ data: { orgId: user.orgId, date: toDate(dto.date), name: dto.name.trim(), optional: dto.optional ?? false } }));
    await this.audit.log(user, { action: 'leave.holiday_added', resource: 'Holiday calendar', details: `${dto.name} on ${dto.date}${h.optional ? ' (optional)' : ''}`, ipAddress: ip });
    return { ...serialize(h), note: keptNote(kept, h.date) };
  }

  async update(id: string, dto: UpdateHolidayDto, user: JwtPayload, ip: string) {
    const current = await this.prisma.holiday.findFirst({ where: { id, orgId: user.orgId } });
    if (!current) throw new NotFoundException('Holiday not found');
    if (dto.date && !isDayKey(dto.date)) throw new BadRequestException('Invalid date');
    const { saved: h, kept } = await this.write(user, [toKey(current.date), dto.date ?? toKey(current.date)], (tx) => tx.holiday.update({
      where: { id },
      data: { ...(dto.date && { date: toDate(dto.date) }), ...(dto.name && { name: dto.name.trim() }), ...(dto.optional !== undefined && { optional: dto.optional }) },
    }));
    await this.audit.log(user, { action: 'leave.holiday_updated', resource: 'Holiday calendar', details: `${h.name} on ${toKey(h.date)}`, ipAddress: ip });
    // The old date stops being a holiday (moved, or made optional): like a removal, a settled day gets no absences now.
    const freed = +h.date !== +current.date || (h.optional && !current.optional);
    const notes = [keptNote(kept, h.date), freed ? await this.unsettledNote(user.orgId, current) : null].filter(Boolean);
    return { ...serialize(h), note: notes.length ? notes.join(' ') : null };
  }

  async remove(id: string, user: JwtPayload, ip: string) {
    const current = await this.prisma.holiday.findFirst({ where: { id, orgId: user.orgId } });
    if (!current) throw new NotFoundException('Holiday not found');
    await this.write(user, [toKey(current.date)], (tx) => tx.holiday.delete({ where: { id } }).then(() => null));
    await this.audit.log(user, { action: 'leave.holiday_removed', resource: 'Holiday calendar', details: `${current.name} on ${toKey(current.date)}`, ipAddress: ip });
    return { success: true, note: await this.unsettledNote(user.orgId, current) };
  }

  /** The day-end job never goes back over a day it has settled, so a removed past holiday stays without absences. */
  private async unsettledNote(orgId: string, h: Saved) {
    if (h.optional) return null;
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, select: { attendanceLastRun: true } });
    if (!org?.attendanceLastRun || h.date > org.attendanceLastRun) return null;
    return `Nobody will be marked absent on ${toKey(h.date)} automatically, because that day was already settled. Record any absences by hand.`;
  }

  /**
   * Saves the holiday, recounts the leave it touches and tidies attendance in one transaction, so a failure leaves
   * nothing half done. A change that makes approved or pending leave use more days than the balance has is refused.
   * Returns how many older absences on the new holiday were kept (see clearAutoAbsences).
   */
  private async write<T extends Saved | null>(user: JwtPayload, dates: DayKey[], save: (tx: Tx) => Promise<T>): Promise<{ saved: T; kept: number }> {
    const ctx = await this.settings.context(user.orgId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockPeople(tx, user.orgId, dates);
        const saved = await save(tx);
        const kept = saved && !saved.optional ? await this.clearAutoAbsences(tx, user.orgId, saved.date) : 0;
        const grown = await recountLeave(tx, user.orgId, { OR: dates.map((d) => ({ startDate: { lte: toDate(d) }, endDate: { gte: toDate(d) } })) });
        await this.assertBalances(tx, user.orgId, ctx, grown);
        return { saved, kept };
      }, { maxWait: 10_000, timeout: 20_000 });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('There is already a holiday on that date');
      throw err;
    }
  }

  /**
   * Takes the leave lock of everyone whose leave or absences this change touches, in id order, before any row is
   * written. Approving or cancelling leave takes the same lock first, so the two queue instead of deadlocking.
   */
  private async lockPeople(tx: Tx, orgId: string, dates: DayKey[]) {
    const days = dates.map(toDate);
    const [leaves, absences] = await Promise.all([
      tx.leaveRequest.findMany({
        where: { employee: { orgId }, status: { in: ['PENDING', 'APPROVED'] }, OR: days.map((d) => ({ startDate: { lte: d }, endDate: { gte: d } })) },
        select: { employeeId: true },
      }),
      tx.attendanceRecord.findMany({ where: { employee: { orgId }, date: { in: days }, status: 'ABSENT' }, select: { employeeId: true } }),
    ]);
    for (const id of [...new Set([...leaves, ...absences].map((r) => r.employeeId))].sort()) await lockLeaveOf(tx, id);
  }

  /**
   * A new holiday is a day off, so absences the system recorded for it by itself no longer hold: those carrying one of
   * the automatic notes (no clock-in, half-day no-show, cancelled leave) and no clock-in are removed. Absences without a
   * note can't be told apart from ones HR set by hand before notes were written, so they are kept and counted; a
   * holiday is not a working day, so they don't count against anyone in the payroll export.
   */
  private async clearAutoAbsences(tx: Tx, orgId: string, date: Date) {
    const unworked = { employee: { orgId }, date, status: 'ABSENT' as const, checkIn: null, checkOut: null };
    await tx.attendanceRecord.deleteMany({ where: { ...unworked, notes: { in: AUTO_ABSENCE_NOTES } } });
    return tx.attendanceRecord.count({ where: { ...unworked, notes: null } });
  }

  private async assertBalances(tx: Tx, orgId: string, ctx: Awaited<ReturnType<LeaveSettingsService['context']>>, grown: GrownLeave[]) {
    const seen = new Set<string>();
    for (const g of grown) {
      const key = `${g.employeeId}:${g.leaveType}:${g.year}`;
      if (seen.has(key) || g.leaveType === 'COMP_OFF' || ctx.policies[g.leaveType].unlimited) continue;
      seen.add(key);
      const balance = (await this.balances.forEmployee(g.employeeId, orgId, g.year, { db: tx, ctx, includeInactive: true })).find((b) => b.leaveType === g.leaveType);
      if (balance?.remaining === null || balance === undefined || balance.remaining >= 0) continue;
      const e = await tx.employee.findUnique({ where: { id: g.employeeId }, select: { firstName: true, lastName: true } });
      throw new BadRequestException(
        `This change would put ${e ? `${e.firstName} ${e.lastName}` : 'an employee'}'s ${balance.label} balance at ${fmt(balance.remaining)} day(s), ` +
        'because their leave would count this day again. Shorten or cancel that leave first, then try again.',
      );
    }
  }
}
