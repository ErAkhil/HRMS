import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { CompleteReviewDto } from './dto/complete-review.dto';
import { canScoreReview, mergeComments, reviewsHeldBy, reviewsToScoreBy } from './reviews.logic';
import { ReviewsService } from './reviews.service';

const as = (role: JwtPayload['role'], employeeId: string | null) => ({ sub: 'u', orgId: 'o1', employeeId, role }) as JwtPayload;
const review = { id: 'r1', revieweeId: 'worker', reviewerId: 'boss', status: 'PENDING' as const, comments: null as string | null };
const selfAssigned = { ...review, reviewerId: 'worker' };

describe('canScoreReview', () => {
  it('allows the assigned reviewer whatever their role, and HR', () => {
    expect(canScoreReview(review, as('MANAGER', 'boss'))).toBe(true);
    expect(canScoreReview(review, as('EMPLOYEE', 'boss'))).toBe(true);
    expect(canScoreReview(review, as('HR_ADMIN', 'hr'))).toBe(true);
    expect(canScoreReview(review, as('SUPER_ADMIN', null))).toBe(true);
  });

  it('refuses other managers and colleagues', () => {
    expect(canScoreReview(review, as('MANAGER', 'other'))).toBe(false);
    expect(canScoreReview(review, as('EMPLOYEE', 'other'))).toBe(false);
    expect(canScoreReview(review, as('MANAGER', null))).toBe(false);
  });

  it('never lets people score themselves, even as their own reviewer or as HR', () => {
    expect(canScoreReview(selfAssigned, as('MANAGER', 'worker'))).toBe(false);
    expect(canScoreReview(selfAssigned, as('HR_ADMIN', 'worker'))).toBe(false);
    expect(canScoreReview(selfAssigned, as('HR_ADMIN', 'hr'))).toBe(true);
  });

  it('is over once the review is completed', () => {
    expect(canScoreReview({ ...review, status: 'COMPLETED' }, as('HR_ADMIN', 'hr'))).toBe(false);
  });
});

describe('mergeComments', () => {
  it('keeps the employee’s notes below the feedback', () => {
    expect(mergeComments('I led the launch', ' Great year ')).toBe("Great year\n\nEmployee's notes:\nI led the launch");
    expect(mergeComments('I led the launch', undefined)).toBe("Employee's notes:\nI led the launch");
    expect(mergeComments(null, 'Great year')).toBe('Great year');
    expect(mergeComments(null, '  ')).toBeNull();
  });
});

describe('ReviewsService.completeReview', () => {
  function setup(found: typeof review | null, count = 1) {
    const findFirst = jest.fn().mockResolvedValue(found);
    const updateMany = jest.fn().mockResolvedValue({ count });
    const service = new ReviewsService({ performanceReview: { findFirst, updateMany } } as unknown as PrismaService);
    return { service, findFirst, updateMany };
  }

  it('completes the review under the name of whoever scored it', async () => {
    const { service, updateMany } = setup({ ...selfAssigned, comments: 'My notes' });
    await service.completeReview('r1', { score: 90, comments: 'Good' }, as('HR_ADMIN', 'hr'));
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'r1', status: { not: 'COMPLETED' } },
      data: {
        score: 90, status: 'COMPLETED', reviewerId: 'hr',
        comments: "Good\n\nEmployee's notes:\nMy notes", completedAt: expect.any(Date) as Date,
      },
    });
  });

  it('hides reviews of other companies', async () => {
    const { service, findFirst } = setup(null);
    await expect(service.completeReview('r1', { score: 90 }, as('HR_ADMIN', 'hr'))).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'r1', reviewee: { orgId: 'o1' } } }));
  });

  it('refuses the reviewee and unrelated managers', async () => {
    const { service, updateMany } = setup(selfAssigned);
    await expect(service.completeReview('r1', { score: 100 }, as('HR_ADMIN', 'worker'))).rejects.toThrow('You cannot score your own review');
    await expect(service.completeReview('r1', { score: 10 }, as('MANAGER', 'other'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('refuses a review that is already completed', async () => {
    const { service } = setup(review, 0);
    await expect(service.completeReview('r1', { score: 90 }, as('MANAGER', 'boss'))).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('ReviewsService.createReviewCycle', () => {
  const dto = { period: 'Q4 2026', type: 'Quarterly' };
  type Assigned = { data: { revieweeId: string; reviewerId: string }[] };

  function setup(employees: { id: string; managerId: string | null }[], otherAdmin: { id: string } | null) {
    const findFirst = jest.fn().mockResolvedValue(otherAdmin);
    const createMany = jest.fn((args: Assigned) => Promise.resolve({ count: args.data.length }));
    const findMany = jest.fn().mockResolvedValue(employees);
    const existing = jest.fn().mockResolvedValue([]);
    const calls: string[] = [];
    const performanceReview = {
      findMany: (args: object) => { calls.push('look'); return existing(args) as Promise<unknown>; },
      createMany: (args: Assigned) => { calls.push('create'); return createMany(args); },
    };
    const $executeRaw = () => { calls.push('lock'); return Promise.resolve(1); };
    const prisma = { employee: { findMany, findFirst }, $transaction: (run: (tx: object) => unknown) => run({ performanceReview, $executeRaw }) };
    const reviewers = () => createMany.mock.calls[0][0].data.map((r) => [r.revieweeId, r.reviewerId]);
    return { service: new ReviewsService(prisma as unknown as PrismaService), findFirst, findMany, createMany, reviewers, existing, calls };
  }

  const team = [{ id: 'hr', managerId: null }, { id: 'worker', managerId: 'boss' }, { id: 'boss', managerId: null }];

  it('gives the person starting the cycle another active admin of their company as reviewer', async () => {
    const { service, findFirst, reviewers } = setup(team, { id: 'hr2' });
    await service.createReviewCycle(dto, as('HR_ADMIN', 'hr'));
    expect(reviewers()).toEqual([['hr', 'hr2'], ['worker', 'boss'], ['boss', 'hr']]);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { orgId: 'o1', isActive: true, id: { not: 'hr' }, user: { isActive: true, role: { in: ['HR_ADMIN', 'SUPER_ADMIN'] } } },
    }));
  });

  it('keeps them as their own reviewer when there is no other admin', async () => {
    const { service, reviewers } = setup(team, null);
    await service.createReviewCycle(dto, as('HR_ADMIN', 'hr'));
    expect(reviewers()).toEqual([['hr', 'hr'], ['worker', 'boss'], ['boss', 'hr']]);
  });

  it('leaves a starter who has a manager with that manager', async () => {
    const { service, findFirst, reviewers } = setup([{ id: 'hr', managerId: 'ceo' }], { id: 'hr2' });
    await service.createReviewCycle(dto, as('HR_ADMIN', 'hr'));
    expect(reviewers()).toEqual([['hr', 'ceo']]);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('covers the whole company for HR, only direct reports for a manager', async () => {
    const { service, findMany, reviewers } = setup([{ id: 'worker', managerId: 'boss' }], null);
    await service.createReviewCycle(dto, as('MANAGER', 'boss'));
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { orgId: 'o1', managerId: 'boss', isActive: true } }));
    expect(reviewers()).toEqual([['worker', 'boss']]);
    await service.createReviewCycle(dto, as('HR_ADMIN', 'hr'));
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { orgId: 'o1', isActive: true } }));
  });

  it('skips people who already have this review, looking under a lock', async () => {
    const { service, reviewers, existing, calls } = setup(team, { id: 'hr2' });
    existing.mockResolvedValue([{ revieweeId: 'worker' }]);
    await expect(service.createReviewCycle(dto, as('HR_ADMIN', 'hr'))).resolves.toEqual({ created: 2, skipped: 1 });
    expect(reviewers().map(([id]) => id)).toEqual(['hr', 'boss']);
    expect(existing).toHaveBeenCalledWith(expect.objectContaining({ where: { ...dto, revieweeId: { in: ['hr', 'worker', 'boss'] } } }));
    expect(calls).toEqual(['lock', 'look', 'create']);
  });

  it('refuses a cycle everyone is already in', async () => {
    const { service, createMany, existing } = setup(team, { id: 'hr2' });
    existing.mockResolvedValue(team.map((e) => ({ revieweeId: e.id })));
    await expect(service.createReviewCycle(dto, as('HR_ADMIN', 'hr'))).rejects.toBeInstanceOf(ConflictException);
    expect(createMany).not.toHaveBeenCalled();
  });

  it('says so when a manager has nobody to review', async () => {
    const { service, createMany } = setup([], null);
    await expect(service.createReviewCycle(dto, as('MANAGER', 'boss'))).rejects.toThrow('You have no active direct reports to review');
    expect(createMany).not.toHaveBeenCalled();
  });
});

describe('CompleteReviewDto', () => {
  const valid = async (body: object) => (await validate(plainToInstance(CompleteReviewDto, body))).length === 0;

  it('takes whole scores from 0 to 100', async () => {
    expect(await valid({ score: 0 })).toBe(true);
    expect(await valid({ score: 100, comments: 'Well done' })).toBe(true);
    for (const score of [-1, 101, 88.5, '90', null, undefined]) expect(await valid({ score })).toBe(false);
  });
});

describe('ReviewsService review lists', () => {
  const row = {
    id: 'r1', revieweeId: 'worker', reviewerId: 'boss', score: 80, type: 'Quarterly', period: 'Q4', status: 'COMPLETED' as const,
    comments: 'Private', completedAt: null, createdAt: new Date('2026-01-01'),
    reviewee: { firstName: 'W', lastName: 'K', title: null, department: null }, reviewer: { firstName: 'B', lastName: 'S', title: null },
  };
  function setup() {
    const findMany = jest.fn().mockResolvedValue([row]);
    const service = new ReviewsService({ performanceReview: { findMany } } as unknown as PrismaService);
    const where = () => (findMany.mock.calls.at(-1) as [{ where: object }])[0].where;
    return { service, findMany, where };
  }

  describe('getOrgReviews', () => {
    it.each(['HR_ADMIN', 'SUPER_ADMIN'] as const)('gives %s the whole own company and nothing more', async (role) => {
      const { service, where } = setup();
      await service.getOrgReviews(as(role, 'hr'));
      expect(where()).toEqual({ reviewee: { orgId: 'o1' } });
    });

    it('gives a manager their own reviews, their direct reports’ and the ones they wrote, in their company only', async () => {
      const { service, where } = setup();
      await service.getOrgReviews(as('MANAGER', 'boss'));
      expect(where()).toEqual({
        reviewee: { orgId: 'o1' },
        OR: [{ revieweeId: 'boss' }, reviewsHeldBy('boss'), { reviewee: { orgId: 'o1', managerId: 'boss' } }],
      });
    });

    it('gives an employee only their own reviews and the ones assigned to them', async () => {
      const { service, where } = setup();
      await service.getOrgReviews(as('EMPLOYEE', 'worker'));
      expect(where()).toEqual({ reviewee: { orgId: 'o1' }, OR: [{ revieweeId: 'worker' }, reviewsHeldBy('worker')] });
    });

    it('returns nothing to a manager without an employee profile', async () => {
      const { service, findMany } = setup();
      await expect(service.getOrgReviews(as('MANAGER', null))).resolves.toEqual([]);
      expect(findMany).not.toHaveBeenCalled();
    });

    it('sends comments only to someone who still has to score the review', async () => {
      const { service, findMany } = setup();
      findMany.mockResolvedValue([{ ...row, status: 'PENDING' }]);
      expect((await service.getOrgReviews(as('MANAGER', 'boss')))[0].employeeNotes).toBe('Private');
      expect((await service.getOrgReviews(as('MANAGER', 'other')))[0].employeeNotes).toBeNull();
      findMany.mockResolvedValue([row]);
      expect((await service.getOrgReviews(as('HR_ADMIN', 'hr')))[0].employeeNotes).toBeNull();
    });
  });

  describe('getReviewsToScore', () => {
    it('leaves out people who have left and reviews that moved to another manager', async () => {
      const { service, where } = setup();
      await service.getReviewsToScore(as('MANAGER', 'boss'));
      expect(where()).toEqual({
        AND: [reviewsToScoreBy('boss'), { revieweeId: { not: 'boss' }, status: { not: 'COMPLETED' }, reviewee: { orgId: 'o1', isActive: true } }],
      });
    });

    it('shows the new manager as reviewer of an open review that moved', async () => {
      const { service, findMany } = setup();
      findMany.mockResolvedValue([{ ...row, status: 'PENDING', reviewee: { ...row.reviewee, managerId: 'nb', manager: { isActive: true, firstName: 'N', lastName: 'B' } } }]);
      const [shown] = await service.getReviewsToScore(as('MANAGER', 'nb'));
      expect(shown.reviewer).toEqual({ firstName: 'N', lastName: 'B' });
      expect(shown.reviewee).toEqual({ firstName: 'W', lastName: 'K', title: null, department: null });
      expect(shown.canScore).toBe(true);
    });
  });

  describe('getEmployeeReviews', () => {
    it('shows people their own reviews with comments', async () => {
      const { service, where } = setup();
      const [shown] = await service.getEmployeeReviews('worker', as('EMPLOYEE', 'worker'));
      expect(where()).toEqual({ revieweeId: 'worker' });
      expect(shown.comments).toBe('Private');
    });

    it('refuses an employee looking at a colleague', async () => {
      const { service, findMany } = setup();
      await expect(service.getEmployeeReviews('other', as('EMPLOYEE', 'worker'))).rejects.toBeInstanceOf(ForbiddenException);
      expect(findMany).not.toHaveBeenCalled();
    });

    it('limits a manager to direct reports and reviews they wrote, in their company', async () => {
      const { service, where } = setup();
      await service.getEmployeeReviews('worker', as('MANAGER', 'boss'));
      expect(where()).toEqual({
        revieweeId: 'worker',
        reviewee: { orgId: 'o1' },
        OR: [{ reviewee: { orgId: 'o1', managerId: 'boss' } }, reviewsHeldBy('boss')],
      });
    });

    it('gives HR anyone in their own company only', async () => {
      const { service, where } = setup();
      await service.getEmployeeReviews('worker', as('HR_ADMIN', 'hr'));
      expect(where()).toEqual({ revieweeId: 'worker', reviewee: { orgId: 'o1' }, OR: [{ reviewee: { orgId: 'o1' } }, reviewsHeldBy('hr')] });
    });
  });
});
