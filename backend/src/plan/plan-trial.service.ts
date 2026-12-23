import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Plan } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JobRunner } from '../jobs/job-runner.service';
import { MailService } from '../mail/mail.service';
import { EventsGateway } from '../events/events.gateway';
import { PlanService } from './plan.service';
import {
  ENDED_EVENT, REMINDER_EVENT, TRIAL_ENDED_STATUS, TRIAL_STATUS,
  endedMail, planAfterTrial, reminderMail, reminderWindowEnd,
} from './plan-trial.logic';

type Ended = { orgId: string; trialPlan: Plan; from: Plan; to: Plan };
export type TrialRunResult = { ended: number; reminded: number };

const SYSTEM_ACTOR = { userId: 'system', userEmail: 'system' };

@Injectable()
export class PlanTrialService {
  private readonly logger = new Logger(PlanTrialService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlanService,
    private readonly mail: MailService,
    private readonly events: EventsGateway,
    private readonly jobs: JobRunner,
  ) {}

  @Cron('20 * * * *')
  async scheduled() {
    await this.jobs.run('plan-trials', 45, async () => {
      const r = await this.runAll();
      if (r.ended || r.reminded) this.logger.log(`Trials: ${r.ended} ended, ${r.reminded} reminded`);
    });
  }

  async runAll(now = new Date()): Promise<TrialRunResult> {
    let ended = 0;
    let reminded = 0;
    const expired = await this.prisma.subscription.findMany({
      where: { status: TRIAL_STATUS, currentPeriodEnd: { lt: now } },
      select: { orgId: true },
    });
    for (const { orgId } of expired) {
      try {
        const done = await this.endTrial(orgId, now);
        if (done) {
          ended++;
          await this.afterEnd(done);
        }
      } catch (err) {
        this.logger.warn(`Ending trial failed for org ${orgId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const ending = await this.prisma.subscription.findMany({
      where: { status: TRIAL_STATUS, currentPeriodEnd: { gte: now, lte: reminderWindowEnd(now) } },
      select: { orgId: true, plan: true, currentPeriodEnd: true, createdAt: true },
    });
    for (const sub of ending) {
      try {
        if (await this.remind(sub, now)) reminded++;
      } catch (err) {
        this.logger.warn(`Trial reminder failed for org ${sub.orgId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return { ended, reminded };
  }

  /** Closes one trial. Locked and re-checked, so a second run or server does nothing. */
  async endTrial(orgId: string, now: Date): Promise<Ended | null> {
    return this.prisma.$transaction(async (tx) => {
      const [sub] = await tx.$queryRaw<{ plan: Plan; status: string; currentPeriodEnd: Date }[]>`
        SELECT plan, status, "currentPeriodEnd" FROM subscriptions WHERE "orgId" = ${orgId} FOR UPDATE`;
      if (sub?.status !== TRIAL_STATUS || sub.currentPeriodEnd >= now) return null;
      const org = await tx.organization.findUnique({ where: { id: orgId }, select: { plan: true } });
      if (!org) return null;
      const to = planAfterTrial(org.plan, sub.plan);
      if (to !== org.plan) await tx.organization.update({ where: { id: orgId }, data: { plan: to } });
      await tx.subscription.update({ where: { orgId }, data: { status: TRIAL_ENDED_STATUS } });
      await tx.auditLog.create({
        data: {
          orgId, ...SYSTEM_ACTOR, action: ENDED_EVENT, resource: `Organization ${orgId}`, ipAddress: 'system',
          details: to === org.plan ? `Trial of ${sub.plan} ended; plan stays ${to}` : `Trial of ${sub.plan} ended; plan changed from ${org.plan} to ${to}`,
        },
      });
      return { orgId, trialPlan: sub.plan, from: org.plan, to };
    });
  }

  private async afterEnd(e: Ended) {
    if (e.to !== e.from) {
      this.plans.invalidate(e.orgId);
      this.events.emitToOrg(e.orgId, 'session:changed', {});
    }
    const to = await this.adminEmails(e.orgId);
    if (to.length) {
      await this.mail.send({ orgId: e.orgId, to, event: ENDED_EVENT, content: endedMail(e.trialPlan, e.to, `${this.mail.appUrl}/upgrade`) });
    }
  }

  // The email log is the record: one reminder per trial, retried next hour only if sending failed.
  private async remind(sub: { orgId: string; plan: Plan; currentPeriodEnd: Date; createdAt: Date }, now: Date) {
    const sent = await this.prisma.emailLog.count({
      where: { orgId: sub.orgId, event: REMINDER_EVENT, status: { not: 'FAILED' }, createdAt: { gte: sub.createdAt } },
    });
    if (sent) return false;
    const to = await this.adminEmails(sub.orgId);
    if (!to.length) return false;
    await this.mail.send({ orgId: sub.orgId, to, event: REMINDER_EVENT, content: reminderMail(sub.plan, sub.currentPeriodEnd, now, `${this.mail.appUrl}/upgrade`) });
    return true;
  }

  private async adminEmails(orgId: string): Promise<string[]> {
    const hr = await this.prisma.user.findMany({ where: { orgId, isActive: true, role: 'HR_ADMIN' }, select: { email: true } });
    if (hr.length) return hr.map((u) => u.email);
    const admins = await this.prisma.user.findMany({ where: { orgId, isActive: true, role: 'SUPER_ADMIN' }, select: { email: true } });
    return admins.map((u) => u.email);
  }
}
