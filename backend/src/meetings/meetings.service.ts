import { Injectable, BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { paging } from '../common/utils/paging';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateMeetingDto } from './dto/create-meeting.dto';
import type { CountMeetingsDto, ListMeetingsDto } from './dto/list-meetings.dto';
import { orgTimeZone } from './org-time-zone';
import { dayWindow, earliestLiveStart, isLive, isPast, meetingStart, tabFilter, tabOrder } from './meetings.logic';

/** HR and managers see every meeting of the company, everyone else the ones they take part in or scheduled. */
export function visibleMeetings(user: JwtPayload): Prisma.MeetingWhereInput {
  const isPrivileged = user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN' || user.role === 'MANAGER';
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
      meetingUrl: m.meetingUrl,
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

    const participantIds = [...new Set(dto.participantIds)];
    const inOrg = await this.prisma.employee.count({ where: { id: { in: participantIds }, orgId: user.orgId } });
    if (inOrg !== participantIds.length) {
      throw new BadRequestException('One or more participants are not in your organization');
    }

    return this.prisma.meeting.create({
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
  }
}
