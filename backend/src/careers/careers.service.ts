import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import { applicantGreeting, teamNotification, type IntroductionMailData } from './careers-mail';
import { cleanOptional, duplicateSince, isHoneypotFilled, maskEmail, maskName, normalizeEmail, TALENT_STATUSES } from './careers.logic';
import type { CreateIntroductionDto, ListIntroductionsDto, UpdateIntroductionDto } from './dto/careers.dto';

/** The visitor sees the same answer whether the row was stored, dropped as spam or already on file. */
const ACCEPTED = { ok: true } as const;

@Injectable()
export class CareersService {
  private readonly logger = new Logger(CareersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  async submit(dto: CreateIntroductionDto, ip: string, now = new Date()) {
    if (isHoneypotFilled(dto.website)) return ACCEPTED;

    const email = normalizeEmail(dto.email);
    const row = await this.prisma.$transaction(async (tx) => {
      // Parallel submits of the same email wait here, so only the first finds nothing and stores a row.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'careers:' + email}))`;
      const recent = await tx.talentIntroduction.findFirst({
        where: { email, createdAt: { gte: duplicateSince(now) } },
        select: { id: true },
      });
      if (recent) return null;
      return tx.talentIntroduction.create({
        data: {
          name: dto.name.trim(),
          email,
          phone: cleanOptional(dto.phone),
          area: dto.area,
          roleTitle: cleanOptional(dto.roleTitle),
          experienceYears: dto.experienceYears ?? null,
          location: cleanOptional(dto.location),
          linkedinUrl: cleanOptional(dto.linkedinUrl),
          portfolioUrl: cleanOptional(dto.portfolioUrl),
          intro: dto.intro.trim(),
          ip,
        },
      });
    });
    if (!row) return ACCEPTED;

    await this.sendMails(row);
    return ACCEPTED;
  }

  private async sendMails(row: IntroductionMailData) {
    const appUrl = this.mail.appUrl;
    const inbox = this.config.get<string>('CAREERS_INBOX')?.trim();
    const jobs = [this.mail.send({ orgId: null, to: row.email, event: 'careers.introduction_received', content: applicantGreeting(row, appUrl) })];
    if (inbox) {
      jobs.push(this.mail.send({ orgId: null, to: inbox, event: 'careers.introduction_team', content: teamNotification(row, appUrl) }));
    }
    const results = await Promise.allSettled(jobs);
    for (const r of results) {
      if (r.status === 'rejected') {
        this.logger.warn(`Introduction ${row.id}: email failed: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
      }
    }
  }

  async list(query: ListIntroductionsDto) {
    const { page, pageSize, window } = paging(query);
    const search = query.search?.trim();
    const base: Prisma.TalentIntroductionWhereInput = {
      ...(query.area ? { area: query.area } : {}),
      ...(search
        ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { email: { contains: search.toLowerCase() } }] }
        : {}),
    };
    const where: Prisma.TalentIntroductionWhereInput = { ...base, ...(query.status ? { status: query.status } : {}) };

    const [items, total, grouped] = await Promise.all([
      this.prisma.talentIntroduction.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...window,
      }),
      this.prisma.talentIntroduction.count({ where }),
      this.prisma.talentIntroduction.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
    ]);

    const counts = Object.fromEntries(TALENT_STATUSES.map((s) => [s, 0])) as Record<string, number>;
    for (const g of grouped) counts[g.status] = g._count._all;
    return { items, total, page, pageSize, counts };
  }

  async get(id: string) {
    const row = await this.prisma.talentIntroduction.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Introduction not found');
    return row;
  }

  async update(id: string, dto: UpdateIntroductionDto, user: JwtPayload, ipAddress: string) {
    const current = await this.get(id);
    const data: Prisma.TalentIntroductionUpdateInput = {};
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.note !== undefined) data.note = cleanOptional(dto.note);

    const updated = await this.prisma.talentIntroduction.update({ where: { id }, data });
    if (dto.status !== undefined && dto.status !== current.status) {
      await this.audit.log(user, {
        action: 'talent.status_changed',
        resource: `TalentIntroduction ${id}`,
        details: `Status changed from ${current.status} to ${dto.status}`,
        ipAddress,
      });
    }
    return updated;
  }

  async remove(id: string, user: JwtPayload, ipAddress: string) {
    const current = await this.get(id);
    await this.prisma.talentIntroduction.delete({ where: { id } });
    await this.audit.log(user, {
      action: 'talent.deleted',
      resource: `TalentIntroduction ${id}`,
      details: `Deleted introduction from ${maskName(current.name)} (${maskEmail(current.email)})`,
      ipAddress,
    });
    return { ok: true };
  }
}
