import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Plan } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { PlanGuard } from './plan.guard';
import { PlanService } from './plan.service';
import { RedisService } from '../redis/redis.service';

function prismaWithPlan(plan: Plan | null) {
  const findUnique = jest.fn().mockResolvedValue(plan ? { plan } : null);
  return { prisma: { organization: { findUnique } } as unknown as PrismaService, findUnique };
}

function ctxFor(min: Plan | undefined, user: { orgId: string } | undefined) {
  const reflector = { getAllAndOverride: jest.fn().mockReturnValue(min) } as unknown as Reflector;
  const ctx = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
  return { reflector, ctx };
}

describe('PlanGuard', () => {
  it('allows routes without a plan requirement', async () => {
    const { prisma } = prismaWithPlan('BASIC');
    const { reflector, ctx } = ctxFor(undefined, undefined);
    await expect(new PlanGuard(reflector, new PlanService(prisma, new RedisService())).canActivate(ctx)).resolves.toBe(true);
  });

  it('allows an org at or above the required plan', async () => {
    const { prisma } = prismaWithPlan('PRO_PLUS');
    const { reflector, ctx } = ctxFor('PRO', { orgId: 'o1' });
    await expect(new PlanGuard(reflector, new PlanService(prisma, new RedisService())).canActivate(ctx)).resolves.toBe(true);
  });

  it('rejects a lower plan with PLAN_REQUIRED', async () => {
    const { prisma } = prismaWithPlan('BASIC');
    const { reflector, ctx } = ctxFor('PRO_MAX', { orgId: 'o1' });
    const err = await new PlanGuard(reflector, new PlanService(prisma, new RedisService())).canActivate(ctx).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ForbiddenException);
    expect((err as ForbiddenException).getResponse()).toMatchObject({ code: 'PLAN_REQUIRED', requiredPlan: 'PRO_MAX' });
  });

  it('rejects when no user was resolved', async () => {
    const { prisma } = prismaWithPlan('PRO_MAX');
    const { reflector, ctx } = ctxFor('PRO', undefined);
    await expect(new PlanGuard(reflector, new PlanService(prisma, new RedisService())).canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('treats a missing org as BASIC', async () => {
    const { prisma } = prismaWithPlan(null);
    await expect(new PlanService(prisma, new RedisService()).hasPlan('gone', 'PRO')).resolves.toBe(false);
  });
});

describe('PlanService cache', () => {
  it('reads the plan once, then again after invalidate()', async () => {
    const { prisma, findUnique } = prismaWithPlan('PRO');
    const plans = new PlanService(prisma, new RedisService());
    await plans.planOf('o1');
    await plans.planOf('o1');
    expect(findUnique).toHaveBeenCalledTimes(1);
    plans.invalidate('o1');
    await plans.planOf('o1');
    expect(findUnique).toHaveBeenCalledTimes(2);
  });
});
