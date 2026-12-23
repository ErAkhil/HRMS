import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { KudosBadge } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import type { PageQueryDto } from '../common/dto/page-query.dto';
import type { GiveKudosDto, LeaderboardQueryDto } from './dto/recognition.dto';
import { DAILY_KUDOS_LIMIT, LEADERBOARD_SIZE, companyDay, companyMonth, hasKudosLeft, monthOf } from './kudos.logic';

const PERSON = { select: { id: true, firstName: true, lastName: true, avatarUrl: true, title: true } } as const;

type Person = { id: string; firstName: string; lastName: string; avatarUrl: string | null; title: string };

const person = (p: Person) => ({ id: p.id, name: `${p.firstName} ${p.lastName}`.trim(), avatarUrl: p.avatarUrl, title: p.title });

@Injectable()
export class KudosService {
  constructor(private readonly prisma: PrismaService) {}

  async give(dto: GiveKudosDto, user: JwtPayload) {
    const fromId = user.employeeId;
    if (!fromId) throw new BadRequestException('Your account has no employee profile, so you cannot give kudos');
    if (dto.toId === fromId) throw new BadRequestException('You cannot give kudos to yourself');

    const [recipient, timeZone] = await Promise.all([
      this.prisma.employee.findFirst({ where: { id: dto.toId, orgId: user.orgId, isActive: true }, select: { id: true } }),
      this.timeZone(user.orgId),
    ]);
    if (!recipient) throw new BadRequestException('Pick an active colleague from your company');

    const { start, end } = companyDay(timeZone);
    const created = await this.prisma.$transaction(async (tx) => {
      // Serialises one giver's kudos, so quick double clicks can't both slip under the daily limit.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'kudos:' + fromId}))`;
      const givenToday = await tx.kudos.count({ where: { fromId, createdAt: { gte: start, lt: end } } });
      if (!hasKudosLeft(givenToday)) {
        throw new HttpException(`You can give up to ${DAILY_KUDOS_LIMIT} kudos a day. Try again tomorrow.`, HttpStatus.TOO_MANY_REQUESTS);
      }
      return tx.kudos.create({
        data: { orgId: user.orgId, fromId, toId: recipient.id, badge: dto.badge, message: dto.message },
        include: { from: PERSON, to: PERSON },
      });
    });
    return this.toItem(created);
  }

  async feed(query: PageQueryDto, user: JwtPayload) {
    const { window, ...position } = paging(query);
    const where = { orgId: user.orgId };
    const [rows, total] = await Promise.all([
      this.prisma.kudos.findMany({ where, include: { from: PERSON, to: PERSON }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...window }),
      this.prisma.kudos.count({ where }),
    ]);
    return { items: rows.map((k) => this.toItem(k)), total, ...position };
  }

  /** The most recognised people of a company month, plus how many people were recognised at all. */
  async leaderboard(query: LeaderboardQueryDto, user: JwtPayload) {
    const timeZone = await this.timeZone(user.orgId);
    const month = query.month ?? monthOf(timeZone);
    const { start, end } = companyMonth(month, timeZone);
    const where = { orgId: user.orgId, createdAt: { gte: start, lt: end } };

    const [top, receivers, badges, totalKudos] = await Promise.all([
      this.prisma.kudos.groupBy({
        by: ['toId'],
        where,
        _count: { _all: true },
        orderBy: [{ _count: { toId: 'desc' } }, { toId: 'asc' }],
        take: LEADERBOARD_SIZE,
      }),
      this.prisma.$queryRaw<{ n: number }[]>`
        SELECT COUNT(DISTINCT "toId")::int AS n FROM kudos
        WHERE "orgId" = ${user.orgId} AND "createdAt" >= ${start} AND "createdAt" < ${end}`,
      this.prisma.kudos.groupBy({ by: ['badge'], where, _count: { _all: true } }),
      this.prisma.kudos.count({ where }),
    ]);

    const people = await this.prisma.employee.findMany({ where: { id: { in: top.map((t) => t.toId) }, orgId: user.orgId }, ...PERSON });
    const byId = new Map(people.map((p) => [p.id, p]));
    return {
      month,
      totalKudos,
      peopleRecognised: receivers[0]?.n ?? 0,
      top: top.flatMap((t) => {
        const p = byId.get(t.toId);
        return p ? [{ ...person(p), count: t._count._all }] : [];
      }),
      badges: badges
        .map((b) => ({ badge: b.badge, count: b._count._all }))
        .sort((a, b) => b.count - a.count || a.badge.localeCompare(b.badge)),
    };
  }

  private toItem(k: { id: string; badge: KudosBadge; message: string; createdAt: Date; from: Person; to: Person }) {
    return { id: k.id, badge: k.badge, message: k.message, createdAt: k.createdAt, from: person(k.from), to: person(k.to) };
  }

  private async timeZone(orgId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, select: { timezone: true } });
    return org?.timezone ?? 'Asia/Kolkata';
  }
}
