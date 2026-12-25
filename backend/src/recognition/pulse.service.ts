import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import type { PageQueryDto } from '../common/dto/page-query.dto';
import { toDate, todayIn } from '../leave/leave-dates';
import type { CreateSurveyDto, RespondDto } from './dto/recognition.dto';
import {
  NOT_ENOUGH_RESPONSES, RESULTS_STEP, closesAtProblem, enoughResponses, enps, isValidScore, participationRate, scoreRange, shownAnswers, summarize,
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
      await this.prisma.$transaction(async (tx) => {
        // The survey row is locked and checked again, so an answer can't land after close() has ended the survey.
        const [locked] = await this.locked(tx, id, user.orgId);
        const at = new Date();
        if (!locked || locked.opensAt > at || locked.closesAt <= at) throw new BadRequestException('This survey is closed');
        // Who took part and what was said are stored apart, with nothing linking the two rows.
        await tx.pulseParticipation.create({ data: { surveyId: id, employeeId } });
        await tx.pulseResponse.create({ data: { surveyId: id, score: dto.score, comment: dto.comment || null, day } });
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('You have already answered this survey');
      }
      throw err;
    }
    return { ok: true };
  }

  async close(id: string, user: JwtPayload) {
    // The same lock as respond(): an answer being saved finishes first, and none starts after.
    const count = await this.prisma.$transaction(async (tx) => {
      await this.locked(tx, id, user.orgId);
      const now = new Date();
      return (await tx.pulseSurvey.updateMany({ where: { id, orgId: user.orgId, closesAt: { gt: now } }, data: { closesAt: now } })).count;
    });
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

  /**
   * Totals only, and nothing at all until enough people answered that no answer points at a person. Results move in
   * steps (shownAnswers), so comparing two views never isolates one new answer.
   */
  async results(id: string, query: PageQueryDto, user: JwtPayload) {
    const survey = await this.owned(id, user.orgId);
    const [responseCount, participants, activeEmployees] = await Promise.all([
      this.prisma.pulseResponse.count({ where: { surveyId: id } }),
      this.prisma.pulseParticipation.count({ where: { surveyId: id, employee: { isActive: true } } }),
      this.prisma.employee.count({ where: { orgId: user.orgId, isActive: true } }),
    ]);
    const now = new Date();
    const open = survey.opensAt <= now && survey.closesAt > now;
    const shownCount = shownAnswers(responseCount, open);
    const base = {
      survey: { ...survey, open },
      responseCount,
      shownCount,
      resultsStep: RESULTS_STEP,
      participationRate: participationRate(participants, activeEmployees),
    };
    if (!enoughResponses(shownCount)) return { ...base, enough: false as const, message: NOT_ENOUGH_RESPONSES };

    const { page, pageSize, window } = paging(query);
    // The oldest answers first (ids grow with time), so a step only ever adds answers to what was shown before.
    const answers = await this.prisma.pulseResponse.findMany({
      where: { surveyId: id }, select: { score: true, comment: true }, orderBy: { id: 'asc' }, take: shownCount,
    });
    const { distribution, average, comments } = summarize(survey.kind, answers);
    return {
      ...base,
      enough: true as const,
      average,
      distribution,
      enps: survey.kind === 'ENPS' ? enps(distribution) : null,
      comments: { items: comments.slice(window.skip, window.skip + window.take), total: comments.length, page, pageSize },
    };
  }

  private locked(tx: Prisma.TransactionClient, id: string, orgId: string) {
    return tx.$queryRaw<{ opensAt: Date; closesAt: Date }[]>`
      SELECT "opensAt", "closesAt" FROM pulse_surveys WHERE id = ${id} AND "orgId" = ${orgId} FOR UPDATE`;
  }

  private async owned(id: string, orgId: string) {
    const survey = await this.prisma.pulseSurvey.findFirst({ where: { id, orgId }, select: SURVEY_FIELDS });
    if (!survey) throw new NotFoundException('Survey not found');
    return survey;
  }
}
