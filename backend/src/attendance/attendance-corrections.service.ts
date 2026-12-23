import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { CorrectionStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { addDays, isDayKey, toDate, toKey, todayIn } from '../leave/leave-dates';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { AttendanceContextService } from './attendance-context.service';
import { CompOffService } from './comp-off.service';
import { AttendanceNotifier } from './attendance-notifier.service';
import { manageableEmployees } from './attendance-scope';
import { DelegationService } from '../leave/delegation.service';
import { checkInStatus, checkOutStatus, earlyBy, expectedDay, lateBy, overBreakBy, workedMinutes } from './attendance-status.logic';
import { formatHHMM, minutesFrom, minutesOfDay, parseHHMM, zonedInstant } from './attendance-time';
import { correctionSpan } from './shift-day.logic';
import type { CreateCorrectionDto } from './dto/correction.dto';

const MAX_DAYS_BACK = 31;
const EMPLOYEE = { select: { id: true, firstName: true, lastName: true, avatarUrl: true, title: true } } as const;

@Injectable()
export class AttendanceCorrectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly context: AttendanceContextService,
    private readonly compOffs: CompOffService,
    private readonly notifier: AttendanceNotifier,
    private readonly delegations: DelegationService,
  ) {}

  /** Your own team plus the teams of anyone whose approvals are handed over to you today. */
  private async team(user: JwtPayload): Promise<Prisma.EmployeeWhereInput | null> {
    const own = manageableEmployees(user);
    const covering = (await this.delegations.active(user.orgId)).filter((h) => h.toUserId === user.sub);
    if (!covering.length) return own;
    const from = await this.prisma.user.findMany({
      where: { orgId: user.orgId, isActive: true, id: { in: covering.map((h) => h.fromUserId) } },
      select: { id: true, email: true, role: true, orgId: true, employee: { select: { id: true } } },
    });
    const scopes: Prisma.EmployeeWhereInput[] = [];
    for (const h of covering) {
      const u = from.find((f) => f.id === h.fromUserId);
      const scope = u && manageableEmployees({ ...user, sub: u.id, email: u.email, role: u.role, employeeId: u.employee?.id ?? null });
      // Whoever set up a handover can't have their own corrections decided through it.
      if (scope) scopes.push({ AND: [scope, { NOT: { userId: h.createdBy } }] });
    }
    if (own) scopes.push(own);
    return scopes.length ? { OR: scopes } : null;
  }

  private view(c: Prisma.AttendanceCorrectionGetPayload<{ include: { employee: typeof EMPLOYEE } }>, tz: string) {
    return {
      id: c.id,
      date: toKey(c.date),
      checkIn: formatHHMM(minutesOfDay(c.checkIn, tz)),
      checkOut: formatHHMM(minutesOfDay(c.checkOut, tz)),
      breakMinutes: c.breakMinutes,
      reason: c.reason,
      status: c.status,
      decisionNote: c.decisionNote,
      decidedAt: c.decidedAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
      employee: c.employee,
    };
  }

  async list(user: JwtPayload, scope: 'mine' | 'team', status?: CorrectionStatus) {
    const ctx = await this.context.forOrg(user.orgId);
    let who: Prisma.AttendanceCorrectionWhereInput;
    if (scope === 'team') {
      const team = await this.team(user);
      if (!team) return [];
      who = { employee: team, NOT: { employeeId: user.employeeId ?? '' } };
    } else {
      if (!user.employeeId) return [];
      who = { employeeId: user.employeeId };
    }
    const rows = await this.prisma.attendanceCorrection.findMany({
      where: { orgId: user.orgId, ...who, ...(status ? { status } : {}) },
      include: { employee: EMPLOYEE },
      orderBy: [{ status: 'asc' }, { date: 'desc' }],
      take: 200,
    });
    return rows.map((r) => this.view(r, ctx.timezone));
  }

  async create(user: JwtPayload, dto: CreateCorrectionDto) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');
    const employeeId = user.employeeId;
    const ctx = await this.context.forOrg(user.orgId);
    const today = todayIn(ctx.timezone);
    if (!isDayKey(dto.date)) throw new BadRequestException('Choose a valid date');
    if (dto.date > today) throw new BadRequestException("You can't correct a future day");
    if (dto.date < addDays(today, -MAX_DAYS_BACK)) throw new BadRequestException(`Corrections are allowed for the last ${MAX_DAYS_BACK} days`);

    const inMin = parseHHMM(dto.checkIn);
    const outMin = parseHHMM(dto.checkOut);
    if (inMin === null || outMin === null) throw new BadRequestException('Times must be HH:MM');
    const span = correctionSpan(await this.context.scheduleFor(employeeId, user.orgId), inMin, outMin);
    if ('problem' in span) throw new BadRequestException(span.problem);
    if (dto.breakMinutes >= span.end - span.start) throw new BadRequestException('The break must be shorter than the time between clock-in and clock-out');
    const checkIn = zonedInstant(dto.date, span.start, ctx.timezone);
    const checkOut = zonedInstant(dto.date, span.end, ctx.timezone);
    if (checkOut > new Date()) throw new BadRequestException("Clock-out can't be in the future");

    const date = toDate(dto.date);
    const [employee, record, leave] = await Promise.all([
      this.prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { startDate: true } }),
      this.prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId, date } }, select: { checkIn: true, checkOut: true } }),
      this.context.approvedLeaveOn(employeeId, dto.date),
    ]);
    if (dto.date < toKey(employee.startDate)) throw new BadRequestException('That day is before your start date');
    if (leave.fullDayOff) throw new ConflictException('You are on approved leave that day. Cancel the leave first if you worked.');
    if (record?.checkIn && !record.checkOut) throw new ConflictException('Clock out first, then request a correction');

    const created = await this.prisma.$transaction(async (tx) => {
      // Two requests sent at once would both find nothing pending.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`correction:${employeeId}:${dto.date}`}))`;
      if (await tx.attendanceCorrection.count({ where: { employeeId, date, status: 'PENDING' } })) {
        throw new ConflictException('You already have a pending correction for this day');
      }
      return tx.attendanceCorrection.create({
        data: { orgId: user.orgId, employeeId, date, checkIn, checkOut, breakMinutes: dto.breakMinutes, reason: dto.reason.trim() },
        include: { employee: EMPLOYEE },
      });
    });
    const out = this.view(created, ctx.timezone);
    void this.notifier.correctionRequested({ employeeId, date: out.date, checkIn: out.checkIn, checkOut: out.checkOut, reason: out.reason });
    return out;
  }

  async cancel(id: string, user: JwtPayload) {
    const { count } = await this.prisma.attendanceCorrection.updateMany({
      where: { id, orgId: user.orgId, employeeId: user.employeeId ?? '', status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    if (!count) throw new NotFoundException('No pending correction found');
    return { success: true };
  }

  async decide(id: string, approve: boolean, note: string | undefined, user: JwtPayload) {
    const team = await this.team(user);
    if (!team) throw new ForbiddenException('You do not approve attendance corrections');
    const c = await this.prisma.attendanceCorrection.findFirst({ where: { id, orgId: user.orgId, employee: team }, include: { employee: EMPLOYEE } });
    if (!c) throw new NotFoundException('Correction not found');
    if (c.employeeId === user.employeeId) throw new ForbiddenException("You can't decide your own correction");
    if (c.status !== 'PENDING') throw new ConflictException('This correction has already been decided');

    const ctx = await this.context.forOrg(user.orgId);
    const day = toKey(c.date);
    if (approve) {
      const record = await this.prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId: c.employeeId, date: c.date } } });
      if (record?.checkIn && !record.checkOut) throw new ConflictException('The employee is still clocked in that day');
    }

    const corrected = approve ? await this.correctedDay(ctx, c.employeeId, day, c.checkIn, c.checkOut, c.breakMinutes) : null;

    // An approval that fails half way must stay pending, or nobody could approve it again.
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.attendanceCorrection.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: approve ? 'APPROVED' : 'REJECTED', decidedBy: user.sub, decidedAt: new Date(), decisionNote: note?.trim() || null },
      });
      if (!count) throw new ConflictException('This correction has already been decided');
      if (!corrected) return;
      await tx.idlePeriod.deleteMany({ where: { employeeId: c.employeeId, date: c.date } });
      await tx.breakPeriod.deleteMany({ where: { record: { employeeId: c.employeeId, date: c.date } } });
      await tx.attendanceRecord.upsert({
        where: { employeeId_date: { employeeId: c.employeeId, date: c.date } },
        create: { employeeId: c.employeeId, date: c.date, ...corrected },
        update: corrected,
      });
      await this.compOffs.syncDay(ctx, c.employeeId, day, tx);
    });

    const decider = user.employeeId
      ? await this.prisma.employee.findUnique({ where: { id: user.employeeId }, select: { firstName: true, lastName: true } })
      : null;
    const view = this.view({ ...c, decisionNote: note?.trim() || null }, ctx.timezone);
    void this.notifier.correctionDecided(
      { employeeId: c.employeeId, date: day, checkIn: view.checkIn, checkOut: view.checkOut, reason: c.reason, decisionNote: view.decisionNote },
      approve,
      decider ? `${decider.firstName} ${decider.lastName}` : user.email,
    );
    return { success: true };
  }

  /** What the attendance record holds once the correction is approved. */
  private async correctedDay(ctx: Awaited<ReturnType<AttendanceContextService['forOrg']>>, employeeId: string, day: string, checkIn: Date, checkOut: Date, breakMinutes: number) {
    const [schedule, leave, working] = await Promise.all([
      this.context.scheduleFor(employeeId, ctx.orgId),
      this.context.approvedLeaveOn(employeeId, day),
      this.context.isWorkingDay(ctx, day),
    ]);
    if (leave.fullDayOff) throw new ConflictException('This day is approved leave. Reject the correction, or have the leave cancelled first.');
    const expected = expectedDay(schedule, leave.halfOff);
    const late = working ? lateBy(minutesFrom(day, checkIn, ctx.timezone), expected, schedule.lateGraceMinutes) : 0;
    const early = working ? earlyBy(minutesFrom(day, checkOut, ctx.timezone), expected, schedule.earlyGraceMinutes, false) : 0;
    const overBreak = working ? overBreakBy(breakMinutes, expected) : 0;
    const worked = workedMinutes(checkIn, checkOut, breakMinutes);
    const status = checkOutStatus({
      current: checkInStatus({ remote: leave.remote, lateMinutes: late }),
      worked,
      minHours: ctx.minHours,
      halfDayLeave: leave.halfOff !== null,
    });
    return {
      checkIn, checkOut, breakMinutes, breakStartedAt: null, status,
      hoursWorked: Math.round((worked / 60) * 100) / 100,
      lateMinutes: late || null, earlyMinutes: early || null, overBreakMinutes: overBreak || null,
      autoClockedOut: false, regularized: true, notes: 'Corrected by approved request',
      // The approved times and break replace the whole day, so idle answered against the old times no longer applies.
      idleMinutes: 0,
    };
  }
}
