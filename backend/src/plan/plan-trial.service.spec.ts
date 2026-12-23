import type { Plan } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { JobRunner } from '../jobs/job-runner.service';
import type { MailService } from '../mail/mail.service';
import type { EventsGateway } from '../events/events.gateway';
import type { PlanService } from './plan.service';
import { PlanTrialService } from './plan-trial.service';
import { planAfterTrial, reminderMail, endedMail } from './plan-trial.logic';

const NOW = new Date('2026-12-23T10:00:00Z');
const PAST = new Date('2026-12-22T10:00:00Z');
const SOON = new Date('2026-12-25T10:00:00Z');

type Sub = { orgId: string; plan: Plan; status: string; currentPeriodEnd: Date; createdAt: Date };

function setup(opts: { subs: Sub[]; orgPlan?: Plan; reminderSent?: number; hr?: string[] }) {
  const orgPlan = opts.orgPlan ?? 'PRO_MAX';
  const tx = {
    $queryRaw: jest.fn((_sql: TemplateStringsArray, orgId: string) => Promise.resolve(opts.subs.filter((s) => s.orgId === orgId))),
    organization: { findUnique: jest.fn().mockResolvedValue({ plan: orgPlan }), update: jest.fn().mockResolvedValue({}) },
    subscription: { update: jest.fn((args: { where: { orgId: string }; data: { status: string } }) => {
      const sub = opts.subs.find((s) => s.orgId === args.where.orgId);
      if (sub) sub.status = args.data.status;
      return Promise.resolve({});
    }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    subscription: {
      findMany: jest.fn((args: { where: { status: string; currentPeriodEnd: { lt?: Date; gte?: Date; lte?: Date } } }) => {
        const { status, currentPeriodEnd: w } = args.where;
        return Promise.resolve(opts.subs.filter((s) => s.status === status
          && (!w.lt || s.currentPeriodEnd < w.lt) && (!w.gte || s.currentPeriodEnd >= w.gte) && (!w.lte || s.currentPeriodEnd <= w.lte)));
      }),
    },
    emailLog: { count: jest.fn().mockResolvedValue(opts.reminderSent ?? 0) },
    user: { findMany: jest.fn().mockResolvedValue((opts.hr ?? ['hr@acme.com']).map((email) => ({ email }))) },
    $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const plans = { invalidate: jest.fn() };
  const mail = { send: jest.fn().mockResolvedValue(null), appUrl: 'https://app.example' };
  const events = { emitToOrg: jest.fn() };
  const jobs = { run: jest.fn((_n: string, _g: number, work: () => Promise<unknown>) => work()) };
  const service = new PlanTrialService(
    prisma as unknown as PrismaService, plans as unknown as PlanService, mail as unknown as MailService,
    events as unknown as EventsGateway, jobs as unknown as JobRunner,
  );
  return { service, prisma, tx, plans, mail, events, jobs };
}

const firstArg = (fn: jest.Mock): unknown => (fn.mock.calls as unknown[][])[0][0];
const sub = (orgId: string, status: string, end: Date): Sub => ({ orgId, plan: 'PRO_MAX', status, currentPeriodEnd: end, createdAt: new Date('2026-12-08T10:00:00Z') });

describe('PlanTrialService', () => {
  it('runs through the job runner, so only one server does it', async () => {
    const { service, jobs } = setup({ subs: [] });
    await service.scheduled();
    expect(jobs.run).toHaveBeenCalledWith('plan-trials', 45, expect.any(Function));
  });

  it('moves an ended trial to Basic in one transaction, with an audit entry, a session refresh and an email', async () => {
    const { service, tx, plans, events, mail } = setup({ subs: [sub('o1', 'trialing', PAST)] });
    await expect(service.runAll(NOW)).resolves.toEqual({ ended: 1, reminded: 0 });
    expect(tx.organization.update).toHaveBeenCalledWith({ where: { id: 'o1' }, data: { plan: 'BASIC' } });
    expect(tx.subscription.update).toHaveBeenCalledWith({ where: { orgId: 'o1' }, data: { status: 'expired' } });
    expect(firstArg(tx.auditLog.create)).toMatchObject({ data: { orgId: 'o1', userId: 'system', action: 'plan.trial_ended' } });
    expect(plans.invalidate).toHaveBeenCalledWith('o1');
    expect(events.emitToOrg).toHaveBeenCalledWith('o1', 'session:changed', {});
    expect(firstArg(mail.send)).toMatchObject({ orgId: 'o1', to: ['hr@acme.com'], event: 'plan.trial_ended' });
  });

  it('only touches trialing subscriptions past their end, like a paid or owner company', async () => {
    const { service, tx, mail } = setup({ subs: [sub('paid', 'active', PAST), sub('later', 'trialing', new Date('2027-01-05T00:00:00Z')), sub('done', 'expired', PAST)] });
    await expect(service.runAll(NOW)).resolves.toEqual({ ended: 0, reminded: 0 });
    expect(tx.organization.update).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('does nothing the second time', async () => {
    const { service, tx, mail } = setup({ subs: [sub('o1', 'trialing', PAST)] });
    await service.runAll(NOW);
    await expect(service.runAll(NOW)).resolves.toEqual({ ended: 0, reminded: 0 });
    expect(tx.organization.update).toHaveBeenCalledTimes(1);
    expect(mail.send).toHaveBeenCalledTimes(1);
  });

  it('re-checks under the lock and skips a trial another run already closed', async () => {
    const subs = [sub('o1', 'trialing', PAST)];
    const { service, tx } = setup({ subs });
    tx.$queryRaw.mockResolvedValueOnce([{ ...subs[0], status: 'expired' }]);
    await expect(service.endTrial('o1', NOW)).resolves.toBeNull();
    expect(tx.subscription.update).not.toHaveBeenCalled();
  });

  it('keeps a plan someone chose during the trial', async () => {
    const { service, tx, plans, events } = setup({ subs: [sub('o1', 'trialing', PAST)], orgPlan: 'PRO' });
    await service.runAll(NOW);
    expect(tx.organization.update).not.toHaveBeenCalled();
    expect(tx.subscription.update).toHaveBeenCalled();
    expect(plans.invalidate).not.toHaveBeenCalled();
    expect(events.emitToOrg).not.toHaveBeenCalled();
  });

  it('reminds once within 3 days of the end', async () => {
    const first = setup({ subs: [sub('o1', 'trialing', SOON)] });
    await expect(first.service.runAll(NOW)).resolves.toEqual({ ended: 0, reminded: 1 });
    expect(firstArg(first.mail.send)).toMatchObject({ event: 'plan.trial_reminder', to: ['hr@acme.com'] });
    expect(first.prisma.emailLog.count).toHaveBeenCalledWith({ where: { orgId: 'o1', event: 'plan.trial_reminder', status: { not: 'FAILED' }, createdAt: { gte: new Date('2026-12-08T10:00:00Z') } } });

    const again = setup({ subs: [sub('o1', 'trialing', SOON)], reminderSent: 1 });
    await expect(again.service.runAll(NOW)).resolves.toEqual({ ended: 0, reminded: 0 });
    expect(again.mail.send).not.toHaveBeenCalled();
  });
});

describe('trial rules', () => {
  it('drop to Basic only from the trial plan', () => {
    expect(planAfterTrial('PRO_MAX', 'PRO_MAX')).toBe('BASIC');
    expect(planAfterTrial('PRO_PLUS', 'PRO_MAX')).toBe('PRO_PLUS');
  });

  it('write emails that say the data is safe and where to upgrade', () => {
    expect(reminderMail('PRO_MAX', SOON, NOW, 'u').subject).toBe('Your Pro Max trial ends in 2 days');
    const ended = endedMail('PRO_MAX', 'BASIC', 'https://app/upgrade');
    expect(ended.paragraphs.join(' ')).toContain('nothing has been deleted');
    expect(ended.action).toEqual({ label: 'Upgrade', url: 'https://app/upgrade' });
  });
});
