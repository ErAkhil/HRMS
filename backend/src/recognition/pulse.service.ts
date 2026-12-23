import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import type { PageQueryDto } from '../common/dto/page-query.dto';
import { toDate, todayIn } from '../leave/leave-dates';
import type { CreateSurveyDto, RespondDto } from './dto/recognition.dto';
import {
  NOT_ENOUGH_RESPONSES, closesAtProblem, enoughResponses, enps, fullDistribution, isValidScore, participationRate, roundAverage, scoreRange,
} from './pulse.logic';

const SURVEY_FIELDS = { id: true, title: true, question: true, kind: true, opensAt: true, closesAt: true, createdAt: true } as const;
const ORDER = [{ closesAt: 'desc' as const }, { id: 'desc' as const }];

@Injectable()
export class PulseService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateSurveyDto, user: JwtPayload) {
    const closesAt = new Date(dto.closesAt);
    const problem = closesAtProblem(closesAt, new Date());
    if (problem) throw new BadRequestException(problem);
    return this.prisma.pulseSurvey.create({
      data: { orgId: user.orgId, title: dto.title, question: dto.question, kind: dto.kind, closesAt, createdBy: user.sub },
      select: SURVEY_FIELDS,
    });
  }

  /** Every survey of the company for HR, with how many answered; never who. */
  async list(query: PageQueryDto, user: JwtPayload) {
    const { window, ...position } = paging(query);
    const where = { orgId: user.orgId };
    const now = new Date();
    const [rows, total] = await Promise.all([
      this.prisma.pulseSurvey.findMany({ where, select: { ...SURVEY_FIELDS, _count: { select: { responses: true } } }, orderBy: ORDER, ...window }),
      this.prisma.pulseSurvey.count({ where }),
    ]);
    return {
      items: rows.map(({ _count, ...s }) => ({ ...s, open: s.opensAt <= now && s.closesAt > now, responseCount: _count.responses })),
      total,
      ...position,
    };
  }

  /** Open surveys the caller hasn't answered yet. */
  async open(query: PageQueryDto, user: JwtPayload) {
    const { window, ...position } = paging(query);
    if (!user.employeeId) return { items: [], total: 0, ...position };
    const now = new Date();
    const where: Prisma.PulseSurveyWhereInput = {
      orgId: user.orgId,
      opensAt: { lte: now },
      closesAt: { gt: now },
      participations: { none: { employeeId: user.employeeId } },
    };
    const [rows, total] = await Promise.all([
      this.prisma.pulseSurvey.findMany({ where, select: SURVEY_FIELDS, orderBy: [{ closesAt: 'asc' }, { id: 'asc' }], ...window }),
      this.prisma.pulseSurvey.count({ where }),
    ]);
    return { items: rows.map((s) => ({ ...s, ...scoreRange(s.kind) })), total, ...position };
  }

  async respond(id: string, dto: RespondDto, user: JwtPayload) {
    const employeeId = user.employeeId;
    if (!employeeId) throw new BadRequestException('Your account has no employee profile, so you cannot answer surveys');
    const survey = await this.owned(id, user.orgId);
    const now = new Date();
    if (survey.opensAt > now || survey.closesAt <= now) throw new BadRequestException('This survey is closed');
    if (!isValidScore(survey.kind, dto.score)) {
      const { min, max } = scoreRange(survey.kind);
      throw new BadRequestException(`Pick a score from ${min} to ${max}`);
    }
    const org = await this.prisma.organization.findUnique({ where: { id: user.orgId }, select: { timezone: true } });
    const day = toDate(todayIn(org?.timezone ?? 'Asia/Kolkata', now));

    try {
      // Who took part and what was said are stored apart, with nothing linking the two rows.
      await this.prisma.$transaction([
        this.prisma.pulseParticipation.create({ data: { surveyId: id, employeeId } }),
        this.prisma.pulseResponse.create({ data: { surveyId: id, score: dto.score, comment: dto.comment || null, day } }),
      ]);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('You have already answered this survey');
      }
      throw err;
    }
    return { ok: true };
  }

  async close(id: string, user: JwtPayload) {
    const now = new Date();
    const { count } = await this.prisma.pulseSurvey.updateMany({ where: { id, orgId: user.orgId, closesAt: { gt: now } }, data: { closesAt: now } });
    if (!count) {
      await this.owned(id, user.orgId);
      throw new BadRequestException('This survey is already closed');
    }
    return { ok: true };
  }

  async remove(id: string, user: JwtPayload) {
    const { count } = await this.prisma.pulseSurvey.deleteMany({ where: { id, orgId: user.orgId } });
    if (!count) throw new NotFoundException('Survey not found');
    return { ok: true };
  }

  /** Totals only, and nothing at all until enough people answered that no answer points at a person. */
  async results(id: string, query: PageQueryDto, user: JwtPayload) {
    const survey = await this.owned(id, user.orgId);
    const [responseCount, participants, activeEmployees] = await Promise.all([
      this.prisma.pulseResponse.count({ where: { surveyId: id } }),
      this.prisma.pulseParticipation.count({ where: { surveyId: id, employee: { isActive: true } } }),
      this.prisma.employee.count({ where: { orgId: user.orgId, isActive: true } }),
    ]);
    const base = {
      survey: { ...survey, open: survey.opensAt <= new Date() && survey.closesAt > new Date() },
      responseCount,
      participationRate: participationRate(participants, activeEmployees),
    };
    if (!enoughResponses(responseCount)) return { ...base, enough: false as const, message: NOT_ENOUGH_RESPONSES };

    const { window, ...position } = paging(query);
    const commentWhere = { surveyId: id, comment: { not: null } };
    const [average, groups, comments, commentTotal] = await Promise.all([
      this.prisma.pulseResponse.aggregate({ where: { surveyId: id }, _avg: { score: true } }),
      this.prisma.pulseResponse.groupBy({ by: ['score'], where: { surveyId: id }, _count: { _all: true } }),
      // Ordered by text, not by time or id (ids grow with time), so the order can't hint at who wrote what.
      this.prisma.pulseResponse.findMany({ where: commentWhere, select: { comment: true }, orderBy: [{ comment: 'asc' }, { id: 'asc' }], ...window }),
      this.prisma.pulseResponse.count({ where: commentWhere }),
    ]);
    const distribution = fullDistribution(survey.kind, groups.map((g) => ({ score: g.score, count: g._count._all })));
    return {
      ...base,
      enough: true as const,
      average: roundAverage(average._avg.score),
      distribution,
      enps: survey.kind === 'ENPS' ? enps(distribution) : null,
      comments: { items: comments.map((c) => c.comment ?? ''), total: commentTotal, ...position },
    };
  }

  private async owned(id: string, orgId: string) {
    const survey = await this.prisma.pulseSurvey.findFirst({ where: { id, orgId }, select: SURVEY_FIELDS });
    if (!survey) throw new NotFoundException('Survey not found');
    return survey;
  }
}
