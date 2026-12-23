import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma, type AttendanceRecord } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { GeolocationService } from '../common/services/geolocation.service';
import { toDate } from '../leave/leave-dates';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { AttendanceContextService, type AttendanceOrgContext } from './attendance-context.service';
import { CompOffService } from './comp-off.service';
import {
  checkInProblem, checkOutStatus, earlyBy, expectedDay, hasPunctuality, lateBy, overBreakBy, statusAfterCheckIn, workedMinutes,
} from './attendance-status.logic';
import { formatHHMM, minutesFrom, zonedInstant } from './attendance-time';
import { breakMinutesBetween, closedBreak } from './break-periods.logic';

type Location = { latitude?: number; longitude?: number };
const EMPLOYEE_CARD = { select: { firstName: true, lastName: true, avatarUrl: true, title: true } } as const;

@Injectable()
export class AttendanceClockService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
    private readonly geolocation: GeolocationService,
    private readonly context: AttendanceContextService,
    private readonly compOffs: CompOffService,
  ) {}

  private employeeOf(user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');
    return user.employeeId;
  }

  private async place(orgId: string, loc: Location, ctx: AttendanceOrgContext) {
    if (loc.latitude === undefined || loc.longitude === undefined) {
      if (ctx.requireLocation) {
        throw new BadRequestException('Your organization requires your location to clock in or out. Allow location access and try again.');
      }
      return null;
    }
    const offices = await this.prisma.officeLocation.findMany({
      where: { orgId, isActive: true },
      select: { id: true, name: true, address: true, latitude: true, longitude: true, radiusMeters: true },
    });
    const details = await this.geolocation.getDetailedLocation(loc.latitude, loc.longitude, offices);
    return { latitude: loc.latitude, longitude: loc.longitude, name: details.address, type: details.locationType };
  }

  /** Today's record plus the expectations that apply to it, for the clock widget. */
  async myToday(user: JwtPayload) {
    if (!user.employeeId) return null;
    const ctx = await this.context.forOrg(user.orgId);
    const { day, record, schedule } = await this.context.currentDay(user.employeeId, ctx);
    const [leave, working] = await Promise.all([
      this.context.approvedLeaveOn(user.employeeId, day),
      this.context.isWorkingDay(ctx, day),
    ]);
    const expected = expectedDay(schedule, leave.halfOff);
    const [breaks, away] = record
      ? await Promise.all([
          this.prisma.breakPeriod.findMany({ where: { recordId: record.id }, select: { start: true, end: true }, orderBy: [{ start: 'asc' }, { id: 'asc' }] }),
          this.prisma.idlePeriod.findMany({ where: { recordId: record.id, deducted: true }, select: { start: true, end: true }, orderBy: [{ start: 'asc' }, { id: 'asc' }] }),
        ])
      : [[], []];
    return {
      record: record && { ...record, hoursWorked: record.hoursWorked === null ? null : Number(record.hoursWorked), breaks, away },
      day,
      workingDay: working,
      schedule: {
        name: schedule.name, start: formatHHMM(expected.start), end: formatHHMM(expected.end), breakMinutes: expected.breakAllowance,
        startsAt: zonedInstant(day, expected.start, ctx.timezone), endsAt: zonedInstant(day, expected.end, ctx.timezone),
      },
      leave,
      requireLocation: ctx.requireLocation,
      advanced: ctx.advanced,
    };
  }

  async checkIn(user: JwtPayload, loc: Location) {
    const employeeId = this.employeeOf(user);
    const ctx = await this.context.forOrg(user.orgId);
    const now = new Date();
    const { day, record: existing, schedule } = await this.context.currentDay(employeeId, ctx, now);
    const problem = checkInProblem(existing);
    if (problem) throw new BadRequestException(problem);

    const leave = await this.context.approvedLeaveOn(employeeId, day);
    if (leave.fullDayOff) throw new BadRequestException('You are on approved leave today');

    const [working, where] = await Promise.all([
      this.context.isWorkingDay(ctx, day),
      this.place(user.orgId, loc, ctx),
    ]);
    // Nobody is late on a day they weren't scheduled to work.
    const late = working && hasPunctuality(existing?.status, leave.halfOff)
      ? lateBy(minutesFrom(day, now, ctx.timezone), expectedDay(schedule, leave.halfOff), schedule.lateGraceMinutes)
      : 0;
    const data = {
      checkIn: now,
      checkInLatitude: where?.latitude ?? null,
      checkInLongitude: where?.longitude ?? null,
      checkInLocationName: where?.name ?? null,
      checkInLocationType: where?.type ?? null,
      status: statusAfterCheckIn(existing?.status, { remote: leave.remote, lateMinutes: late }),
      lateMinutes: late || null,
      // A note on an absence explains the absence, which no longer holds.
      ...(existing?.status === 'ABSENT' && { notes: null }),
    };
    const record = existing
      ? await this.fillCheckIn(existing, data)
      : await this.prisma.attendanceRecord.create({ data: { employeeId, date: toDate(day), ...data }, include: { employee: EMPLOYEE_CARD } })
        .catch((err: unknown) => {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new BadRequestException('Already checked in today');
          throw err;
        });

    this.events.emitToOrg(user.orgId, 'attendance:checkin', {
      employeeId,
      name: `${record.employee.firstName} ${record.employee.lastName}`,
      avatarUrl: record.employee.avatarUrl,
      title: record.employee.title,
      checkIn: record.checkIn?.toISOString(),
      status: record.status,
    });
    this.events.emitToOrg(user.orgId, 'attendance:status-changed', { employeeId, previousStatus: existing?.status ?? null, status: record.status });
    return record;
  }

  /** Guarded on the status it was decided from, so leave approved a moment ago isn't overwritten. */
  private async fillCheckIn(existing: Pick<AttendanceRecord, 'id' | 'status'>, data: Prisma.AttendanceRecordUpdateManyMutationInput) {
    const { count } = await this.prisma.attendanceRecord.updateMany({ where: { id: existing.id, status: existing.status, checkIn: null }, data });
    if (!count) throw new ConflictException('Your attendance was just updated. Refresh and try again.');
    return this.prisma.attendanceRecord.findUniqueOrThrow({ where: { id: existing.id }, include: { employee: EMPLOYEE_CARD } });
  }

  async checkOut(user: JwtPayload, loc: Location) {
    const employeeId = this.employeeOf(user);
    const ctx = await this.context.forOrg(user.orgId);
    const now = new Date();
    const { day, record, schedule } = await this.context.currentDay(employeeId, ctx, now);
    if (!record?.checkIn || record.checkOut) throw new BadRequestException('Cannot check out');

    const breakMinutes = record.breakMinutes + (record.breakStartedAt ? Math.round((now.getTime() - record.breakStartedAt.getTime()) / 60_000) : 0);
    const [leave, working, where] = await Promise.all([
      this.context.approvedLeaveOn(employeeId, day),
      this.context.isWorkingDay(ctx, day),
      this.place(user.orgId, loc, ctx),
    ]);
    const expected = expectedDay(schedule, leave.halfOff);
    const worked = workedMinutes(record.checkIn, now, breakMinutes + record.idleMinutes);
    const status = checkOutStatus({ current: record.status, worked, minHours: ctx.minHours, halfDayLeave: leave.halfOff !== null });
    const early = working && hasPunctuality(record.status, leave.halfOff)
      ? earlyBy(minutesFrom(day, now, ctx.timezone), expected, schedule.earlyGraceMinutes, false)
      : 0;
    const overBreak = working ? overBreakBy(breakMinutes, expected) : 0;

    const openBreak = record.breakStartedAt ? closedBreak(record.id, record.breakStartedAt, now) : null;
    // Guarded on checkOut: null so two simultaneous check-outs can't both apply.
    const count = await this.prisma.$transaction(async (tx) => {
      const closed = await tx.attendanceRecord.updateMany({
        where: { id: record.id, checkOut: null },
        data: {
          checkOut: now,
          checkOutLatitude: where?.latitude ?? null,
          checkOutLongitude: where?.longitude ?? null,
          checkOutLocationName: where?.name ?? null,
          checkOutLocationType: where?.type ?? null,
          breakMinutes,
          breakStartedAt: null,
          hoursWorked: Math.round((worked / 60) * 100) / 100,
          status,
          earlyMinutes: early || null,
          overBreakMinutes: overBreak || null,
        },
      });
      if (closed.count && openBreak) await tx.breakPeriod.create({ data: openBreak });
      return closed.count;
    });
    if (!count) throw new BadRequestException('Cannot check out');
    const updated = await this.prisma.attendanceRecord.findUniqueOrThrow({ where: { id: record.id }, include: { employee: EMPLOYEE_CARD } });
    await this.compOffs.syncDay(ctx, employeeId, day);

    if (status !== record.status) {
      this.events.emitToOrg(user.orgId, 'attendance:status-changed', { employeeId, previousStatus: record.status, status });
    }
    this.events.emitToOrg(user.orgId, 'attendance:checkout', {
      employeeId,
      name: `${updated.employee.firstName} ${updated.employee.lastName}`,
      avatarUrl: updated.employee.avatarUrl,
      title: updated.employee.title,
      checkOut: updated.checkOut?.toISOString(),
      hoursWorked: updated.hoursWorked ? Number(updated.hoursWorked) : null,
    });
    return updated;
  }

  async startBreak(user: JwtPayload) {
    const employeeId = this.employeeOf(user);
    const ctx = await this.context.forOrg(user.orgId);
    const { day } = await this.context.currentDay(employeeId, ctx);
    const { count } = await this.prisma.attendanceRecord.updateMany({
      where: { employeeId, date: toDate(day), checkIn: { not: null }, checkOut: null, breakStartedAt: null },
      data: { breakStartedAt: new Date() },
    });
    if (!count) throw new ConflictException('You need to be clocked in and not already on a break');
    return { success: true };
  }

  async endBreak(user: JwtPayload) {
    const employeeId = this.employeeOf(user);
    const ctx = await this.context.forOrg(user.orgId);
    const { record } = await this.context.currentDay(employeeId, ctx);
    if (!record?.breakStartedAt || record.checkOut) throw new ConflictException('You are not on a break');
    const now = new Date();
    const minutes = breakMinutesBetween(record.breakStartedAt, now);
    const period = closedBreak(record.id, record.breakStartedAt, now);
    const count = await this.prisma.$transaction(async (tx) => {
      const ended = await tx.attendanceRecord.updateMany({
        where: { id: record.id, breakStartedAt: record.breakStartedAt },
        // The portal sends no heartbeats during a break; restarting the beat clock keeps the break from reading as idle.
        data: { breakStartedAt: null, breakMinutes: { increment: minutes }, lastBeatAt: now },
      });
      if (ended.count && period) await tx.breakPeriod.create({ data: period });
      return ended.count;
    });
    if (!count) throw new ConflictException('You are not on a break');
    return { success: true, breakMinutes: record.breakMinutes + minutes };
  }

  async backfillLocation(user: JwtPayload, latitude: number, longitude: number) {
    const employeeId = this.employeeOf(user);
    const ctx = await this.context.forOrg(user.orgId);
    const { record } = await this.context.currentDay(employeeId, ctx);
    if (!record?.checkIn) throw new BadRequestException('No active attendance record for today');

    const data: Prisma.AttendanceRecordUpdateInput = {};
    if (record.checkInLatitude === null || record.checkInLongitude === null) {
      data.checkInLatitude = latitude;
      data.checkInLongitude = longitude;
    }
    if (record.checkOut && (record.checkOutLatitude === null || record.checkOutLongitude === null)) {
      data.checkOutLatitude = latitude;
      data.checkOutLongitude = longitude;
    }
    if (Object.keys(data).length === 0) return { success: true, updated: false };
    await this.prisma.attendanceRecord.update({ where: { id: record.id }, data });
    return { success: true, updated: true };
  }
}
