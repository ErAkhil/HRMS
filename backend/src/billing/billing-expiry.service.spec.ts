import type { Plan } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { JobRunner } from '../jobs/job-runner.service';
import type { PlanService } from '../plan/plan.service';
import type { EventsGateway } from '../events/events.gateway';
import { BillingExpiryService } from './billing-expiry.service';
import { expiryWarning, graceCutoff, inGrace } from './billing.logic';

const NOW = new Date('2026-12-29T10:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);

type Payment = { orgId: string; plan: Plan; status: string; periodEnd: Date | null };
type World = { orgs: Record<string, Plan>; subs: Record<string, string>; payments: Payment[] };

function setup(world: World) {
  const latestPaid = (orgId: string) => world.payments
    .filter((p) => p.orgId === orgId && p.status === 'PAID' && p.periodEnd)
    .sort((a, b) => b.periodEnd!.getTime() - a.periodEnd!.getTime())[0] ?? null;
  const tx = {
    $queryRaw: jest.fn((_sql: TemplateStringsArray, orgId: string) => Promise.resolve(world.subs[orgId] ? [{ status: world.subs[orgId] }] : [])),
    billingPayment: { findFirst: jest.fn((a: { where: { orgId: string } }) => Promise.resolve(latestPaid(a.where.orgId))) },
    organization: {
      findUnique: jest.fn((a: { where: { id: string } }) => Promise.resolve(world.orgs[a.where.id] ? { plan: world.orgs[a.where.id] } : null)),
      update: jest.fn((a: { where: { id: string }; data: { plan: Plan } }) => { world.orgs[a.where.id] = a.data.plan; return Promise.resolve({}); }),
    },
    subscription: { update: jest.fn((a: { where: { orgId: string }; data: { status: string } }) => { world.subs[a.where.orgId] = a.data.status; return Promise.resolve({}); }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    billingPayment: {
      // Mirrors the groupBy: orgs whose latest PAID periodEnd is before the cutoff.
      groupBy: jest.fn((a: { having: { periodEnd: { _max: { lt: Date } } } }) => {
        const orgIds = [...new Set(world.payments.filter((p) => p.status === 'PAID').map((p) => p.orgId))];
        return Promise.resolve(orgIds.filter((id) => (latestPaid(id)?.periodEnd ?? NOW) < a.having.periodEnd._max.lt).map((orgId) => ({ orgId })));
      }),
    },
    $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const plans = { invalidate: jest.fn() };
  const events = { emitToOrg: jest.fn() };
  const jobs = { run: jest.fn((_n: string, _g: number, work: () => Promise<unknown>) => work()) };
  const service = new BillingExpiryService(
    prisma as unknown as PrismaService, plans as unknown as PlanService, events as unknown as EventsGateway, jobs as unknown as JobRunner,
  );
  return { service, tx, plans, events, jobs };
}

describe('BillingExpiryService', () => {
  it('runs through the job runner, so only one server does it', async () => {
    const { service, jobs } = setup({ orgs: {}, subs: {}, payments: [] });
    await service.scheduled();
    expect(jobs.run).toHaveBeenCalledWith('billing-expiry', 45, expect.any(Function));
  });

  it('lowers a company to Basic once its paid period is past the grace, and tells every server', async () => {
    const world: World = { orgs: { a: 'PRO' }, subs: { a: 'active' }, payments: [{ orgId: 'a', plan: 'PRO', status: 'PAID', periodEnd: daysAgo(4) }] };
    const { service, tx, plans, events } = setup(world);
    expect(await service.runAll(NOW)).toBe(1);
    expect(world.orgs.a).toBe('BASIC');
    expect(world.subs.a).toBe('expired');
    expect((tx.auditLog.create.mock.calls as [{ data: { action: string } }][])[0][0].data.action).toBe('billing.period_ended');
    expect(plans.invalidate).toHaveBeenCalledWith('a');
    expect(events.emitToOrg).toHaveBeenCalledWith('a', 'session:changed', {});
    expect(await service.runAll(NOW)).toBe(0);
  });

  it('keeps a different plan an admin set, and only closes the period', async () => {
    const world: World = { orgs: { a: 'PRO_MAX' }, subs: { a: 'active' }, payments: [{ orgId: 'a', plan: 'PRO', status: 'PAID', periodEnd: daysAgo(10) }] };
    const { service } = setup(world);
    await service.runAll(NOW);
    expect(world.orgs.a).toBe('PRO_MAX');
    expect(world.subs.a).toBe('expired');
  });

  it('leaves a company inside the grace alone', async () => {
    const world: World = { orgs: { a: 'PRO' }, subs: { a: 'active' }, payments: [{ orgId: 'a', plan: 'PRO', status: 'PAID', periodEnd: daysAgo(2) }] };
    const { service, plans } = setup(world);
    expect(await service.runAll(NOW)).toBe(0);
    expect(world.orgs.a).toBe('PRO');
    expect(plans.invalidate).not.toHaveBeenCalled();
  });

  it('leaves a renewed company alone', async () => {
    const world: World = {
      orgs: { a: 'PRO' }, subs: { a: 'active' },
      payments: [
        { orgId: 'a', plan: 'PRO', status: 'PAID', periodEnd: daysAgo(30) },
        { orgId: 'a', plan: 'PRO', status: 'PAID', periodEnd: new Date('2027-01-29T10:00:00Z') },
      ],
    };
    const { service } = setup(world);
    expect(await service.runAll(NOW)).toBe(0);
    expect(world.orgs.a).toBe('PRO');
    // Even if a stale list named it, the locked re-check sees the renewal.
    expect(await service.endPeriod('a', NOW)).toBeNull();
  });

  it('never touches a company without online payments, or one whose subscription is not active', async () => {
    const world: World = {
      orgs: { admin: 'PRO_MAX', trial: 'PRO_MAX' }, subs: { admin: 'active', trial: 'trialing' },
      payments: [{ orgId: 'trial', plan: 'PRO', status: 'PAID', periodEnd: daysAgo(10) }, { orgId: 'admin', plan: 'PRO', status: 'FAILED', periodEnd: null }],
    };
    const { service, tx } = setup(world);
    expect(await service.runAll(NOW)).toBe(0);
    expect(world.orgs).toEqual({ admin: 'PRO_MAX', trial: 'PRO_MAX' });
    expect(tx.organization.update).not.toHaveBeenCalled();
  });
});

describe('grace and warning', () => {
  it('is in grace for 3 days after the end, and warns from 7 days before until the grace ends', () => {
    expect(graceCutoff(NOW)).toEqual(daysAgo(3));
    expect(inGrace(daysAgo(1), NOW)).toBe(true);
    expect(inGrace(daysAgo(4), NOW)).toBe(false);
    expect(inGrace(daysAgo(-1), NOW)).toBe(false);
    expect(inGrace(null, NOW)).toBe(false);
    expect(expiryWarning(daysAgo(-6), NOW)).toBe(true);
    expect(expiryWarning(daysAgo(-8), NOW)).toBe(false);
    expect(expiryWarning(daysAgo(2), NOW)).toBe(true);
    expect(expiryWarning(daysAgo(4), NOW)).toBe(false);
  });
});
