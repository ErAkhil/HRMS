import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Plan } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JobRunner } from '../jobs/job-runner.service';
import { PlanService } from '../plan/plan.service';
import { EventsGateway } from '../events/events.gateway';
import { TRIAL_ENDED_STATUS, planAfterTrial } from '../plan/plan-trial.logic';
import { planName } from '../plan/seat-limits.logic';
import { EXPIRED_EVENT, graceCutoff } from './billing.logic';

type Lowered = { orgId: string; from: Plan; to: Plan };

const SYSTEM_ACTOR = { userId: 'system', userEmail: 'system' };

/**
 * Ends paid periods that ran out more than the grace ago, the way an ended trial is closed: a company still on the
 * plan it paid for drops to Basic, and one moved to another plan by an admin keeps it. Companies that never paid
 * online have no payments and are never touched.
 */
@Injectable()
export class BillingExpiryService {
  private readonly logger = new Logger(BillingExpiryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlanService,
    private readonly events: EventsGateway,
    private readonly jobs: JobRunner,
  ) {}

  @Cron('40 * * * *')
  async scheduled() {
    await this.jobs.run('billing-expiry', 45, async () => {
      const ended = await this.runAll();
      if (ended) this.logger.log(`Paid periods ended: ${ended}`);
    });
  }

  async runAll(now = new Date()): Promise<number> {
    const lapsed = await this.prisma.billingPayment.groupBy({
      by: ['orgId'],
      where: { status: 'PAID' },
      _max: { periodEnd: true },
      having: { periodEnd: { _max: { lt: graceCutoff(now) } } },
    });
    let ended = 0;
    for (const { orgId } of lapsed) {
      try {
        const done = await this.endPeriod(orgId, now);
        if (done) {
          ended++;
          this.afterEnd(done);
        }
      } catch (err) {
        this.logger.warn(`Ending the paid period failed for org ${orgId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return ended;
  }

  /** Locked and re-checked: a renewal paid a moment ago, or another run, leaves nothing to do. */
  async endPeriod(orgId: string, now: Date): Promise<Lowered | null> {
    return this.prisma.$transaction(async (tx) => {
      const [sub] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM subscriptions WHERE "orgId" = ${orgId} FOR UPDATE`;
      if (sub?.status !== 'active') return null;
      const latest = await tx.billingPayment.findFirst({
        where: { orgId, status: 'PAID' },
        orderBy: [{ periodEnd: 'desc' }, { id: 'desc' }],
        select: { plan: true, periodEnd: true },
      });
      if (!latest?.periodEnd || latest.periodEnd >= graceCutoff(now)) return null;
      const org = await tx.organization.findUnique({ where: { id: orgId }, select: { plan: true } });
      if (!org) return null;
      const to = planAfterTrial(org.plan, latest.plan);
      if (to !== org.plan) await tx.organization.update({ where: { id: orgId }, data: { plan: to } });
      await tx.subscription.update({ where: { orgId }, data: { status: TRIAL_ENDED_STATUS, plan: to } });
      await tx.auditLog.create({
        data: {
          orgId, ...SYSTEM_ACTOR, action: EXPIRED_EVENT, resource: `Organization ${orgId}`, ipAddress: 'system',
          details: `Paid ${planName(latest.plan)} period ended ${latest.periodEnd.toISOString().slice(0, 10)}; `
            + (to === org.plan ? `plan stays ${planName(to)}` : `plan changed from ${planName(org.plan)} to ${planName(to)}`),
        },
      });
      return { orgId, from: org.plan, to };
    });
  }

  private afterEnd(e: Lowered) {
    this.plans.invalidate(e.orgId);
    this.events.emitToOrg(e.orgId, 'session:changed', {});
  }
}
