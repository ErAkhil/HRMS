import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import type { PageQueryDto } from '../common/dto/page-query.dto';
import type { SaveAnnouncementDto } from './dto/announcement.dto';
import { FEED_ORDER, audienceOf, isExpired, isInAudience, managesAnnouncements, visibleTo } from './announcements.logic';

const NO_PROFILE = 'Your account has no employee profile, so there are no announcements to show';

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  /** HR sees every announcement, expired included; everyone else sees the live ones meant for them. */
  async list(query: PageQueryDto, user: JwtPayload) {
    const { window, ...position } = paging(query);
    const now = new Date();
    const reader = await this.reader(user);
    let where: Prisma.AnnouncementWhereInput;
    if (managesAnnouncements(user.role)) where = { orgId: user.orgId };
    else if (reader) where = visibleTo(reader, now);
    else throw new BadRequestException(NO_PROFILE);

    const [rows, total] = await Promise.all([
      this.prisma.announcement.findMany({ where, orderBy: FEED_ORDER, ...window }),
      this.prisma.announcement.count({ where }),
    ]);
    const ids = rows.map((r) => r.id);
    const [departments, acks] = await Promise.all([
      this.departmentNames(user.orgId, rows.map((r) => r.departmentId)),
      reader && ids.length
        ? this.prisma.announcementAck.findMany({ where: { employeeId: reader.id, announcementId: { in: ids } }, select: { announcementId: true, ackAt: true } })
        : Promise.resolve<{ announcementId: string; ackAt: Date }[]>([]),
    ]);
    const acked = new Map(acks.map((a) => [a.announcementId, a.ackAt]));
    return {
      items: rows.map((a) => ({
        ...a,
        departmentName: a.departmentId ? departments.get(a.departmentId) ?? null : null,
        expired: isExpired(a, now),
        inAudience: !!reader && isInAudience(a, reader) && !isExpired(a, now),
        acknowledged: acked.has(a.id),
        ackAt: acked.get(a.id) ?? null,
      })),
      total,
      ...position,
    };
  }

  /** How many live announcements still wait for this employee's confirmation. */
  async pendingAcks(user: JwtPayload) {
    const reader = await this.reader(user);
    if (!reader) return { count: 0 };
    const count = await this.prisma.announcement.count({
      where: { ...visibleTo(reader, new Date()), requiresAck: true, acks: { none: { employeeId: reader.id } } },
    });
    return { count };
  }

  async create(dto: SaveAnnouncementDto, user: JwtPayload) {
    const data = await this.validated(dto, user.orgId);
    const created = await this.prisma.announcement.create({ data: { ...data, orgId: user.orgId, authorId: user.sub } });
    // A department announcement must not reach the rest of the company, so only company-wide ones are pushed.
    if (!created.departmentId) {
      this.events.emitToOrg(user.orgId, 'announcement:new', { id: created.id, title: created.title, pinned: created.pinned, requiresAck: created.requiresAck });
    }
    return created;
  }

  async update(id: string, dto: SaveAnnouncementDto, user: JwtPayload) {
    await this.ownedBy(id, user.orgId);
    const data = await this.validated(dto, user.orgId);
    return this.prisma.announcement.update({ where: { id }, data });
  }

  async remove(id: string, user: JwtPayload) {
    const { count } = await this.prisma.announcement.deleteMany({ where: { id, orgId: user.orgId } });
    if (!count) throw new NotFoundException('Announcement not found');
    return { ok: true };
  }

  async acknowledge(id: string, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('Your account has no employee profile, so you cannot confirm announcements');
    const [announcement, reader] = await Promise.all([this.ownedBy(id, user.orgId), this.reader(user)]);
    if (!reader) throw new BadRequestException('Your employee profile is not active');
    if (!announcement.requiresAck) throw new BadRequestException('This announcement does not need a confirmation');
    if (!isInAudience(announcement, reader)) throw new BadRequestException('This announcement is not meant for you');
    if (isExpired(announcement, new Date())) throw new BadRequestException('This announcement has expired');

    const ack = await this.prisma.announcementAck.upsert({
      where: { announcementId_employeeId: { announcementId: id, employeeId: reader.id } },
      create: { announcementId: id, employeeId: reader.id },
      update: {},
    });
    return { acknowledged: true, ackAt: ack.ackAt };
  }

  /** Confirmed vs expected among today's audience, and one page of the people who haven't confirmed yet. */
  async acknowledgements(id: string, query: PageQueryDto, user: JwtPayload) {
    const announcement = await this.ownedBy(id, user.orgId);
    const { window, ...position } = paging(query);
    const audience = audienceOf(announcement);
    const pendingWhere: Prisma.EmployeeWhereInput = { ...audience, announcementAcks: { none: { announcementId: id } } };
    const [audienceSize, acknowledged, pending, total] = await Promise.all([
      this.prisma.employee.count({ where: audience }),
      this.prisma.announcementAck.count({ where: { announcementId: id, employee: audience } }),
      this.prisma.employee.findMany({
        where: pendingWhere,
        select: { id: true, firstName: true, lastName: true, title: true, avatarUrl: true, department: { select: { name: true } } },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
        ...window,
      }),
      this.prisma.employee.count({ where: pendingWhere }),
    ]);
    return {
      requiresAck: announcement.requiresAck,
      audience: audienceSize,
      acknowledged,
      pending: {
        items: pending.map((e) => ({
          id: e.id,
          name: `${e.firstName} ${e.lastName}`.trim(),
          title: e.title,
          avatarUrl: e.avatarUrl,
          department: e.department?.name ?? null,
        })),
        total,
        ...position,
      },
    };
  }

  private async ownedBy(id: string, orgId: string) {
    const found = await this.prisma.announcement.findFirst({ where: { id, orgId } });
    if (!found) throw new NotFoundException('Announcement not found');
    return found;
  }

  private async reader(user: JwtPayload) {
    if (!user.employeeId) return null;
    return this.prisma.employee.findFirst({
      where: { id: user.employeeId, orgId: user.orgId, isActive: true },
      select: { id: true, orgId: true, departmentId: true },
    });
  }

  private async validated(dto: SaveAnnouncementDto, orgId: string) {
    const departmentId = dto.departmentId ?? null;
    if (departmentId) {
      const department = await this.prisma.department.findFirst({ where: { id: departmentId, orgId }, select: { id: true } });
      if (!department) throw new BadRequestException('Department not found');
    }
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (expiresAt && expiresAt <= new Date()) throw new BadRequestException('The expiry date must be in the future');
    return {
      title: dto.title,
      body: dto.body,
      pinned: dto.pinned ?? false,
      requiresAck: dto.requiresAck ?? false,
      departmentId,
      expiresAt,
    };
  }

  private async departmentNames(orgId: string, ids: (string | null)[]) {
    const wanted = [...new Set(ids.filter((id): id is string => !!id))];
    if (!wanted.length) return new Map<string, string>();
    const rows = await this.prisma.department.findMany({ where: { id: { in: wanted }, orgId }, select: { id: true, name: true } });
    return new Map(rows.map((d) => [d.id, d.name]));
  }
}
