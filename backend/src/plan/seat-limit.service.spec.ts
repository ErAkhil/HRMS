import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import type { Plan } from '@prisma/client';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { PrismaService } from '../prisma/prisma.service';
import { PlanController } from './plan.controller';
import { SeatLimitService } from './seat-limit.service';

function db(plan: Plan, active: number) {
  const calls: string[] = [];
  return {
    calls,
    $queryRaw: jest.fn((sql: TemplateStringsArray) => {
      calls.push(sql.join('?').includes('FOR UPDATE') ? 'lock' : 'read');
      return Promise.resolve([]);
    }),
    organization: { findUnique: jest.fn(() => { calls.push('plan'); return Promise.resolve({ plan }); }) },
    employee: { count: jest.fn(() => { calls.push('count'); return Promise.resolve(active); }) },
    subscription: { findUnique: jest.fn().mockResolvedValue(null) },
  };
}

const service = (d: ReturnType<typeof db>) => new SeatLimitService(d as unknown as PrismaService);

describe('PlanController', () => {
  it('is for signed-in HR and super admins, on every plan', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, PlanController)).toEqual([JwtAuthGuard, RolesGuard]);
    expect(Reflect.getMetadata(ROLES_KEY, PlanController)).toEqual(['HR_ADMIN', 'SUPER_ADMIN']);
  });
});

describe('SeatLimitService.assertCanAdd', () => {
  it('counts active employees of that company only', async () => {
    const d = db('BASIC', 3);
    await service(d).assertCanAdd('o1');
    expect(d.employee.count).toHaveBeenCalledWith({ where: { orgId: 'o1', isActive: true } });
    expect(d.organization.findUnique).toHaveBeenCalledWith({ where: { id: 'o1' }, select: { plan: true } });
  });

  it('allows adding below the limit and returns the state after the addition', async () => {
    await expect(service(db('BASIC', 7)).assertCanAdd('o1')).resolves.toMatchObject({ used: 8, warn: true, overLimit: false });
  });

  it('allows adding inside the grace with an over-limit warning', async () => {
    await expect(service(db('BASIC', 10)).assertCanAdd('o1', 2)).resolves.toMatchObject({ used: 12, overLimit: true, blocked: true });
  });

  it('refuses past limit plus grace with a clear upgrade message', async () => {
    const err = await service(db('BASIC', 12)).assertCanAdd('o1').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ForbiddenException);
    const body = (err as ForbiddenException).getResponse() as { code: string; message: string };
    expect(body.code).toBe('SEAT_LIMIT');
    expect(body.message).toMatch(/Basic plan includes 10 employees.*Upgrade/);
  });

  it('refuses an import that would overshoot, even if one more would fit', async () => {
    await expect(service(db('PRO', 105)).assertCanAdd('o1', 6)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service(db('PRO', 105)).assertCanAdd('o1', 5)).resolves.toMatchObject({ used: 110 });
  });

  it('never limits Pro Max', async () => {
    await expect(service(db('PRO_MAX', 10_000)).assertCanAdd('o1', 1000)).resolves.toMatchObject({ limit: null, blocked: false });
  });

  it('locks the company row and counts inside the given transaction', async () => {
    const root = db('BASIC', 0);
    const tx = db('BASIC', 4);
    await service(root).assertCanAdd('o1', 1, tx as never);
    expect(tx.calls[0]).toBe('lock');
    expect(tx.calls).toContain('count');
    expect(root.calls).toEqual([]);
  });
});

describe('SeatLimitService.overview', () => {
  it('shows trial days left only while trialing', async () => {
    const d = db('PRO_MAX', 4);
    const now = new Date('2026-12-20T10:00:00Z');
    d.subscription.findUnique.mockResolvedValueOnce({ plan: 'PRO_MAX', status: 'trialing', currentPeriodEnd: new Date('2026-12-22T09:00:00Z') });
    await expect(service(d).overview('o1', now)).resolves.toMatchObject({ used: 4, trial: { plan: 'PRO_MAX', daysLeft: 2 } });
    d.subscription.findUnique.mockResolvedValueOnce({ plan: 'PRO_MAX', status: 'expired', currentPeriodEnd: new Date('2026-12-01T00:00:00Z') });
    await expect(service(d).overview('o1', now)).resolves.toMatchObject({ trial: null });
    expect(d.subscription.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { orgId: 'o1' } }));
  });
});
