import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { canScoreReview, currentReviewerId, reviewsToScoreBy } from './reviews.logic';
import { ReviewsService } from './reviews.service';

const as = (role: JwtPayload['role'], employeeId: string | null) => ({ sub: 'u', orgId: 'o1', employeeId, role }) as JwtPayload;
const review = { id: 'r1', revieweeId: 'worker', reviewerId: 'boss', status: 'PENDING' as const, comments: null as string | null };

describe('ReviewsService.scheduleSelfReview', () => {
  it.each([
    ['the manager', 'boss', { id: 'hr' }, 'boss'],
    ['another admin without a manager', null, { id: 'hr' }, 'hr'],
    ['themselves when there is nobody else', null, null, 'worker'],
  ])('is reviewed by %s', async (_name, managerId, otherAdmin, reviewerId) => {
    const { service, create } = selfSetup(managerId, otherAdmin);
    await service.scheduleSelfReview({ period: 'Q4 2026', type: 'Self' }, as('EMPLOYEE', 'worker'));
    expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({ revieweeId: 'worker', reviewerId }) as object });
  });

  it('refuses a second review of the same type and period, checked under the cycle lock', async () => {
    const { service, create, findFirst, executeRaw } = selfSetup('boss', null, { id: 'r0' });
    await expect(service.scheduleSelfReview({ period: 'Q4 2026', type: 'Self' }, as('EMPLOYEE', 'worker'))).rejects.toThrow(ConflictException);
    expect(executeRaw).toHaveBeenCalled();
    expect(findFirst).toHaveBeenCalledWith({ where: { revieweeId: 'worker', period: 'Q4 2026', type: 'Self' }, select: { id: true } });
    expect(create).not.toHaveBeenCalled();
  });
});

function selfSetup(managerId: string | null, otherAdmin: { id: string } | null, existing: { id: string } | null = null) {
  const create = jest.fn();
  const findFirst = jest.fn().mockResolvedValue(existing);
  const executeRaw = jest.fn();
  const tx = { $executeRaw: executeRaw, performanceReview: { findFirst, create } };
  const employee = { findUnique: jest.fn().mockResolvedValue({ managerId }), findFirst: jest.fn().mockResolvedValue(otherAdmin) };
  const prisma = { employee, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) };
  return { service: new ReviewsService(prisma as unknown as PrismaService), create, findFirst, executeRaw };
}

describe('reviews follow the current manager', () => {
  const moved = { ...review, reviewee: { managerId: 'newboss', manager: { isActive: true } } };
  it('gives an open review to the reviewee’s current active manager, not the one it was created for', () => {
    expect(currentReviewerId(moved)).toBe('newboss');
    expect(canScoreReview(moved, as('MANAGER', 'newboss'))).toBe(true);
    expect(canScoreReview(moved, as('MANAGER', 'boss'))).toBe(false);
  });

  it('keeps the stored reviewer when there is no active manager', () => {
    expect(currentReviewerId({ ...review, reviewee: { managerId: null } })).toBe('boss');
    expect(currentReviewerId({ ...review, reviewee: { managerId: 'gone', manager: { isActive: false } } })).toBe('boss');
  });

  it('lists to score only current reports’ reviews and ones held for people without an active manager', () => {
    expect(reviewsToScoreBy('boss')).toEqual({
      OR: [
        { reviewee: { managerId: 'boss', manager: { isActive: true } } },
        { reviewerId: 'boss', reviewee: { OR: [{ managerId: null }, { manager: { isActive: false } }] } },
      ],
    });
  });

  it('lets the new manager complete the moved review, and refuses the old one', async () => {
    const findFirst = jest.fn().mockResolvedValue(moved);
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const service = new ReviewsService({ performanceReview: { findFirst, updateMany } } as unknown as PrismaService);
    await expect(service.completeReview('r1', { score: 40 }, as('MANAGER', 'boss'))).rejects.toBeInstanceOf(ForbiddenException);
    await service.completeReview('r1', { score: 40 }, as('MANAGER', 'newboss'));
    expect((updateMany.mock.calls[0] as [{ data: unknown }])[0].data).toMatchObject({ reviewerId: 'newboss', score: 40 });
  });
});
