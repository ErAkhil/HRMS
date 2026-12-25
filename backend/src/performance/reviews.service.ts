import { Injectable, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { manageableEmployees } from '../attendance/attendance-scope';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CompleteReviewDto } from './dto/complete-review.dto';
import type { CreateReviewCycleDto } from './dto/create-review-cycle.dto';
import type { ScheduleSelfReviewDto } from './dto/schedule-self-review.dto';
import { canScoreReview, mayScoreReview, mergeComments, REVIEWEE_MANAGER, reviewsHeldBy, reviewsToScoreBy, withoutExisting } from './reviews.logic';

const PARTIES = {
  reviewee: {
    select: {
      firstName: true, lastName: true, title: true, department: { select: { name: true } },
      managerId: true, manager: { select: { isActive: true, firstName: true, lastName: true } },
    },
  },
  reviewer: { select: { firstName: true, lastName: true } },
} satisfies Prisma.PerformanceReviewInclude;

type ReviewRow = Prisma.PerformanceReviewGetPayload<{ include: typeof PARTIES }>;

function serializeForScoring(r: ReviewRow, user: JwtPayload) {
  const canScore = canScoreReview(r, user);
  const { managerId, manager, ...reviewee } = r.reviewee;
  // An open review shows who will score it now; a scored one keeps whoever scored it.
  const movedTo = r.status !== 'COMPLETED' && managerId && manager?.isActive && managerId !== r.reviewerId ? manager : null;
  return {
    id: r.id, score: r.score, type: r.type, period: r.period, status: r.status,
    completedAt: r.completedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    reviewee,
    reviewer: movedTo ? { firstName: movedTo.firstName, lastName: movedTo.lastName } : r.reviewer,
    canScore,
    employeeNotes: canScore ? r.comments : null,
  };
}

function reviewsVisibleTo(user: JwtPayload): Prisma.PerformanceReviewWhereInput | null {
  const inOrg = { reviewee: { orgId: user.orgId } };
  if (user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN') return inOrg;
  if (!user.employeeId) return null;
  const scope = manageableEmployees(user);
  return {
    ...inOrg,
    OR: [
      { revieweeId: user.employeeId },
      reviewsHeldBy(user.employeeId),
      ...(scope ? [{ reviewee: scope }] : []),
    ],
  };
}

@Injectable()
export class ReviewsService {
  constructor(private prisma: PrismaService) {}

  async createReviewCycle(dto: CreateReviewCycleDto, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');

    const scope = manageableEmployees(user);
    if (!scope) throw new ForbiddenException();

    const employees = await this.prisma.employee.findMany({
      where: { ...scope, isActive: true },
      select: { id: true, managerId: true },
    });

    if (employees.length === 0) {
      throw new BadRequestException(user.role === 'MANAGER' ? 'You have no active direct reports to review' : 'No active employees found');
    }

    const starterId = user.employeeId;
    const starterNeedsReviewer = employees.some((emp) => emp.id === starterId && !emp.managerId);
    const starterReviewerId = starterNeedsReviewer ? await this.reviewerWithoutManager(starterId, user.orgId) : starterId;

    const data = employees.map((emp) => ({
      revieweeId: emp.id,
      reviewerId: emp.managerId ?? (emp.id === starterId ? starterReviewerId : starterId),
      period: dto.period,
      type: dto.type,
    }));

    return this.prisma.$transaction(async (tx) => {
      // Two people starting the same cycle at once would both find nothing and create it twice.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'review-cycle:' + user.orgId}))`;
      const existing = await tx.performanceReview.findMany({
        where: { period: dto.period, type: dto.type, revieweeId: { in: data.map((r) => r.revieweeId) } },
        select: { revieweeId: true },
      });
      const missing = withoutExisting(data, existing);
      if (missing.length === 0) throw new ConflictException('This review cycle has already been started for everyone');
      const { count } = await tx.performanceReview.createMany({ data: missing });
      return { created: count, skipped: data.length - missing.length };
    });
  }

  /** Another active HR admin, else a super admin. With neither it is the person themselves, on paper only: nobody may score themselves. */
  private async reviewerWithoutManager(employeeId: string, orgId: string) {
    const admin = await this.prisma.employee.findFirst({
      where: { orgId, isActive: true, id: { not: employeeId }, user: { isActive: true, role: { in: ['HR_ADMIN', 'SUPER_ADMIN'] } } },
      select: { id: true },
      // Roles sort in schema order, where SUPER_ADMIN comes before HR_ADMIN.
      orderBy: [{ user: { role: 'desc' } }, { createdAt: 'asc' }],
    });
    return admin?.id ?? employeeId;
  }

  async scheduleSelfReview(dto: ScheduleSelfReviewDto, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');

    const employee = await this.prisma.employee.findUnique({
      where: { id: user.employeeId },
      select: { managerId: true },
    });

    const reviewerId = employee?.managerId ?? (await this.reviewerWithoutManager(user.employeeId, user.orgId));

    const revieweeId = user.employeeId;
    return this.prisma.$transaction(async (tx) => {
      // The same lock as starting a cycle, so a double click or a cycle started at the same moment can't add a second one.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'review-cycle:' + user.orgId}))`;
      const existing = await tx.performanceReview.findFirst({
        where: { revieweeId, period: dto.period, type: dto.type },
        select: { id: true },
      });
      if (existing) throw new ConflictException(`You already have a ${dto.type} review for ${dto.period}`);
      return tx.performanceReview.create({
        data: { revieweeId, reviewerId, period: dto.period, type: dto.type, comments: dto.notes },
      });
    });
  }

  async getMyReviews(user: JwtPayload) {
    if (!user.employeeId) return [];
    const rows = await this.prisma.performanceReview.findMany({
      where: { revieweeId: user.employeeId },
      include: { reviewer: { select: { firstName: true, lastName: true, title: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id, score: r.score, type: r.type, period: r.period,
      status: r.status, comments: r.comments,
      completedAt: r.completedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      reviewer: r.reviewer,
      canScore: canScoreReview(r, user),
    }));
  }

  /**
   * HR sees the whole company; a manager their own reviews, their direct reports' and reviews they wrote.
   * Comments are private, so they are only sent to people who still have to score the review.
   */
  async getOrgReviews(user: JwtPayload) {
    const where = reviewsVisibleTo(user);
    if (!where) return [];
    const rows = await this.prisma.performanceReview.findMany({
      where,
      include: PARTIES,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => serializeForScoring(r, user));
  }

  /** Open reviews assigned to this user, whatever their role: a reviewer can be a plain employee. */
  async getReviewsToScore(user: JwtPayload) {
    if (!user.employeeId) return [];
    const rows = await this.prisma.performanceReview.findMany({
      where: {
        AND: [
          reviewsToScoreBy(user.employeeId),
          // People who have left drop out; HR can still close their reviews from the company list.
          { revieweeId: { not: user.employeeId }, status: { not: 'COMPLETED' }, reviewee: { orgId: user.orgId, isActive: true } },
        ],
      },
      include: PARTIES,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => serializeForScoring(r, user));
  }

  async completeReview(id: string, dto: CompleteReviewDto, user: JwtPayload) {
    const review = await this.prisma.performanceReview.findFirst({
      where: { id, reviewee: { orgId: user.orgId } },
      select: { id: true, revieweeId: true, reviewerId: true, status: true, comments: true, reviewee: REVIEWEE_MANAGER },
    });
    if (!review) throw new NotFoundException('Review not found');
    if (review.revieweeId === user.employeeId) throw new ForbiddenException('You cannot score your own review');
    if (!mayScoreReview(review, user)) throw new ForbiddenException('Only the assigned reviewer or HR can score this review');

    const { count } = await this.prisma.performanceReview.updateMany({
      where: { id: review.id, status: { not: 'COMPLETED' } },
      data: {
        score: dto.score,
        comments: mergeComments(review.comments, dto.comments),
        status: 'COMPLETED',
        completedAt: new Date(),
        // The employee sees the reviewer's name next to the score, so it has to be whoever gave it.
        ...(user.employeeId && { reviewerId: user.employeeId }),
      },
    });
    if (count === 0) throw new ConflictException('This review has already been completed');
    return { success: true };
  }

  /** Comments are private: you see your own, managers their direct reports' and reviews they wrote, HR everyone's. */
  async getEmployeeReviews(employeeId: string, user: JwtPayload) {
    if (employeeId === user.employeeId) return this.getMyReviews(user);
    const scope = manageableEmployees(user);
    if (!scope) throw new ForbiddenException('You can only see your own reviews');
    const rows = await this.prisma.performanceReview.findMany({
      where: {
        revieweeId: employeeId,
        reviewee: { orgId: user.orgId },
        OR: [{ reviewee: scope }, ...(user.employeeId ? [reviewsHeldBy(user.employeeId)] : [])],
      },
      include: { reviewer: { select: { firstName: true, lastName: true, title: true } }, reviewee: REVIEWEE_MANAGER },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id, score: r.score, type: r.type, period: r.period,
      status: r.status, comments: r.comments,
      completedAt: r.completedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      reviewer: r.reviewer ?? null,
      canScore: canScoreReview(r, user),
    }));
  }
}
