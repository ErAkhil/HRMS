import { Injectable, NotFoundException } from '@nestjs/common';
import type { BillingPaymentStatus, Plan } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PlanService, PLAN_RANK } from '../plan/plan.service';
import { EventsGateway } from '../events/events.gateway';
import { TRIAL_STATUS } from '../plan/plan-trial.logic';
import { InvoiceService } from './invoice.service';
import { paidDetails, periodEndAfter, planAfterPayment, type PaidPlan } from './billing.logic';

export type ApplyResult = { applied: boolean; orgId: string };

type LockedPayment = { id: string; orgId: string; plan: Plan; months: number; amount: number; status: BillingPaymentStatus; createdById: string };

/**
 * The one path that turns a payment into a plan, for the checkout callback and the webhook alike. The payment row is
 * locked and re-checked inside the transaction, so a second call, a retried webhook or another server finds it PAID and
 * changes nothing.
 */
@Injectable()
export class BillingApplyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlanService,
    private readonly events: EventsGateway,
    private readonly invoices: InvoiceService,
  ) {}

  /** `orgId` limits the lookup to the caller's company; the webhook passes none because Razorpay is the caller. */
  async markPaid(orderId: string, paymentId: string, source: 'checkout' | 'webhook', orgId?: string, now = new Date()): Promise<ApplyResult> {
    const result = await this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<LockedPayment[]>`
        SELECT id, "orgId", plan, months, amount, status, "createdById" FROM billing_payments
        WHERE "razorpayOrderId" = ${orderId} FOR UPDATE`;
      if (!row || (orgId && row.orgId !== orgId)) throw new NotFoundException('Payment not found');
      if (row.status === 'PAID') return { applied: false, orgId: row.orgId };

      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${row.orgId} FOR UPDATE`;
      const [org, sub, lastPaid, payer] = await Promise.all([
        tx.organization.findUnique({ where: { id: row.orgId }, select: { plan: true } }),
        tx.subscription.findUnique({ where: { orgId: row.orgId }, select: { status: true } }),
        tx.billingPayment.findFirst({
          where: { orgId: row.orgId, status: 'PAID', periodEnd: { gt: now } },
          orderBy: [{ periodEnd: 'desc' }, { id: 'desc' }],
          select: { plan: true, periodEnd: true },
        }),
        tx.user.findUnique({ where: { id: row.createdById }, select: { email: true } }),
      ]);
      if (!org) throw new NotFoundException('Organization not found');

      const paid = row.plan as PaidPlan;
      const trialing = sub?.status === TRIAL_STATUS;
      const paidUntil = lastPaid?.periodEnd && PLAN_RANK[lastPaid.plan] >= PLAN_RANK[paid] ? { plan: lastPaid.plan, end: lastPaid.periodEnd } : null;
      const periodEnd = periodEndAfter(now, paid, row.months, paidUntil);
      const plan = planAfterPayment(org.plan, paid, trialing);

      await tx.billingPayment.update({
        where: { id: row.id },
        data: { status: 'PAID', razorpayPaymentId: paymentId, paidAt: now, periodEnd, failureReason: null },
      });
      await this.invoices.issue(tx, row, now);
      if (plan !== org.plan) await tx.organization.update({ where: { id: row.orgId }, data: { plan } });
      await tx.subscription.upsert({
        where: { orgId: row.orgId },
        create: { orgId: row.orgId, plan, status: 'active', currentPeriodEnd: periodEnd },
        update: { plan, status: 'active', currentPeriodEnd: periodEnd },
      });
      await tx.auditLog.create({
        data: {
          orgId: row.orgId, userId: row.createdById, userEmail: payer?.email ?? 'unknown', action: 'billing.paid',
          resource: `Organization ${row.orgId}`, ipAddress: source === 'webhook' ? 'razorpay' : 'checkout',
          details: paidDetails({ amount: row.amount, months: row.months, paid, paymentId, from: org.plan, to: plan, periodEnd, trialing }),
        },
      });
      return { applied: true, orgId: row.orgId };
    });

    if (result.applied) {
      this.plans.invalidate(result.orgId);
      this.events.emitToOrg(result.orgId, 'session:changed', {});
    }
    return result;
  }

  /** Records a failed attempt. A PAID order stays PAID: Razorpay can report a failed try before a later success. */
  async markFailed(orderId: string, reason: string): Promise<boolean> {
    const { count } = await this.prisma.billingPayment.updateMany({
      where: { razorpayOrderId: orderId, status: 'CREATED' },
      data: { status: 'FAILED', failureReason: reason.slice(0, 500) },
    });
    return count > 0;
  }
}
