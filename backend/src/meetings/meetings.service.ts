import { Injectable, BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { paging } from '../common/utils/paging';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateMeetingDto } from './dto/create-meeting.dto';
import type { CountMeetingsDto, ListMeetingsDto } from './dto/list-meetings.dto';
import { orgTimeZone } from './org-time-zone';
import { MAX_MEETING_MINS, clashes, dayWindow, earliestLiveStart, isLive, isPast, isWebLink, meetingStart, startsInPast, tabFilter, tabOrder } from './meetings.logic';

export const BOOKING_BUSY = 'Someone is booking the same people. Try again.';
/** Waiting for other bookings of the same people counts towards the transaction's time. */
const BOOKING_TIMEOUT_MS = 15_000;

/**
 * HR sees every meeting of the company. Everyone else, managers included, sees the ones they take part in or scheduled,
 * so HR's one-to-ones stay between HR and the people invited.
 */
export function visibleMeetings(user: JwtPayload): Prisma.MeetingWhereInput {
  const isPrivileged = user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN';
  if (isPrivileged) return { orgId: user.orgId };
  return {
    orgId: user.orgId,
    OR: [{ participants: { some: { employeeId: user.employeeId ?? '__NONE__' } } }, { createdById: user.sub }],
  };
}

@Injectable()
export class MeetingsService {
  constructor(private prisma: PrismaService) {}

  /** One page of the upcoming, live or past meetings, with the number of each. */
  async getMeetings(user: JwtPayload, query: ListMeetingsDto) {
    const { page, pageSize, window } = paging(query);
    const when = query.when ?? 'upcoming';
    const now = new Date();
    const scope = visibleMeetings(user);
    const liveIds = await this.liveMeetingIds(scope, now);

    const [meetings, upcoming, past] = await Promise.all([
      this.prisma.meeting.findMany({
        where: { AND: [scope, tabFilter(when, now, liveIds)] },
        include: {
          participants: {
            include: {
              employee: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } },
            },
          },
        },
        orderBy: tabOrder(when),
        ...window,
      }),
      this.prisma.meeting.count({ where: { AND: [scope, tabFilter('upcoming', now, liveIds)] } }),
      this.prisma.meeting.count({ where: { AND: [scope, tabFilter('past', now, liveIds)] } }),
    ]);
    const counts = { upcoming, live: liveIds.length, past };

    const items = meetings.map((m) => ({
      id: m.id,
      title: m.title,
      type: m.type,
      scheduledAt: m.scheduledAt.toISOString(),
      durationMins: m.durationMins,
      platform: m.platform,
      // Older rows may hold a link that isn't http(s); it is never handed out as a link.
      meetingUrl: m.meetingUrl && isWebLink(m.meetingUrl) ? m.meetingUrl : null,
      agenda: m.agenda,
      isLive: isLive(m, now),
      isPast: isPast(m, now),
      participants: m.participants.map((p) => ({
        id: p.employee.id,
        name: `${p.employee.firstName} ${p.employee.lastName}`,
        avatarUrl: p.employee.avatarUrl,
      })),
    }));
    return { items, total: counts[when], page, pageSize, counts };
  }

  /** Counts today's meetings, in the company's time zone, unless a period is given. */
  async countMeetings(user: JwtPayload, { from, to }: CountMeetingsDto) {
    const scheduledAt = from && to
      ? { gte: new Date(from), lt: new Date(to) }
      : dayWindow(await orgTimeZone(this.prisma, user.orgId));
    const count = await this.prisma.meeting.count({
      where: { ...visibleMeetings(user), scheduledAt },
    });
    return { count };
  }

  private async liveMeetingIds(scope: Prisma.MeetingWhereInput, now: Date) {
    const { _max } = await this.prisma.meeting.aggregate({
      where: { ...scope, scheduledAt: { lte: now } },
      _max: { durationMins: true },
    });
    if (_max.durationMins === null) return [];
    const started = await this.prisma.meeting.findMany({
      where: { ...scope, scheduledAt: { lte: now, gt: earliestLiveStart(_max.durationMins, now) } },
      select: { id: true, scheduledAt: true, durationMins: true },
    });
    return started.filter((m) => isLive(m, now)).map((m) => m.id);
  }

  async getMeetingEmployees(user: JwtPayload) {
    const employees = await this.prisma.employee.findMany({
      where: { orgId: user.orgId, isActive: true },
      select: {
        id: true, firstName: true, lastName: true,
        avatarUrl: true, title: true,
        department: { select: { name: true } },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });

    return employees.map((e) => ({
      id: e.id,
      name: `${e.firstName} ${e.lastName}`,
      avatarUrl: e.avatarUrl,
      title: e.title,
      department: e.department?.name ?? null,
    }));
  }

  async createMeeting(dto: CreateMeetingDto, user: JwtPayload) {
    if (dto.participantIds.length === 0) {
      throw new BadRequestException('Add at least one participant');
    }

    const scheduledAt = meetingStart(dto.date, dto.time, await orgTimeZone(this.prisma, user.orgId));
    if (!scheduledAt) throw new BadRequestException('Invalid date or time');
    if (startsInPast(scheduledAt, new Date())) throw new BadRequestException('The meeting must start in the future');

    const participantIds = [...new Set(dto.participantIds)];
    const invitees = await this.prisma.employee.findMany({
      where: { id: { in: participantIds }, orgId: user.orgId },
      select: { id: true, userId: true, firstName: true, lastName: true, isActive: true },
    });
    if (invitees.length !== participantIds.length) {
      throw new BadRequestException('One or more participants are not in your organization');
    }
    const inactive = invitees.find((e) => !e.isActive);
    if (inactive) throw new BadRequestException(`${inactive.firstName} ${inactive.lastName} is no longer active`);

    const slot = { scheduledAt, durationMins: dto.durationMins };
    // Only the people taking part are busy: HR may book meetings it doesn't attend, the creator only counts when invited.
    // One lock per person, in a fixed order, so two bookings for the same person can't both pass the check.
    const lockKeys = participantIds.map((id) => `meeting:${id}`).sort();

    try {
      return await this.book(dto, user, participantIds, invitees, slot, lockKeys);
    } catch (err) {
      // P2028: the transaction ran out of time, usually waiting behind another booking of the same people.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2028') throw new ConflictException(BOOKING_BUSY);
      throw err;
    }
  }

  private book(dto: CreateMeetingDto, user: JwtPayload, participantIds: string[], invitees: Invitee[], slot: { scheduledAt: Date; durationMins: number }, lockKeys: string[]) {
    const { scheduledAt } = slot;
    return this.prisma.$transaction(async (tx) => {
      for (const key of lockKeys) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
      const nearby = await tx.meeting.findMany({
        where: {
          orgId: user.orgId,
          scheduledAt: {
            gt: new Date(scheduledAt.getTime() - MAX_MEETING_MINS * 60_000),
            lt: new Date(scheduledAt.getTime() + dto.durationMins * 60_000),
          },
          participants: { some: { employeeId: { in: participantIds } } },
        },
        select: { scheduledAt: true, durationMins: true, participants: { select: { employeeId: true } } },
      });
      const clash = nearby.find((m) => m.participants.some((p) => participantIds.includes(p.employeeId)) && clashes(m, slot));
      if (clash) throw new ConflictException(clashMessage(clash, invitees, user));

      return tx.meeting.create({
        data: {
          orgId: user.orgId,
          title: dto.title,
          type: dto.type,
          scheduledAt,
          durationMins: dto.durationMins,
          platform: dto.platform,
          meetingUrl: dto.meetingUrl ?? null,
          agenda: dto.agenda ?? null,
          createdById: user.sub,
          participants: {
            create: participantIds.map((employeeId) => ({ employeeId })),
          },
        },
      });
    }, { timeout: BOOKING_TIMEOUT_MS, maxWait: BOOKING_TIMEOUT_MS });
  }
}

type Busy = { participants: { employeeId: string }[] };
type Invitee = { id: string; userId: string; firstName: string; lastName: string };

function clashMessage(clash: Busy, invitees: Invitee[], user: JwtPayload) {
  const takesPart = (employeeId: string | null) => !!employeeId && clash.participants.some((p) => p.employeeId === employeeId);
  if (invitees.some((e) => e.id === user.employeeId) && takesPart(user.employeeId)) return 'You already have a meeting at that time';
  const busy = invitees.find((e) => takesPart(e.id));
  return busy ? `${busy.firstName} ${busy.lastName} already has a meeting at that time` : 'Someone invited already has a meeting at that time';
}
