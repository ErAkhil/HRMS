import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TRIAL_STATUS } from '../plan/plan-trial.logic';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { BillingApplyService } from './billing-apply.service';
import { PAYMENTS_OFF, RazorpayClient } from './razorpay.client';
import {
  BILLING_MONTHS, CURRENCY, GRACE_DAYS, GST_PERCENT, gstSplit, MONTHLY_PRICE_PAISE, PAID_PLANS, amountFor, checkoutSignatureValid, expiryWarning, inGrace,
  parseWebhook, purchaseRefusal, webhookSignatureValid, type BillingMonths, type PaidPlan,
} from './billing.logic';
import type { CreateOrderDto } from './dto/create-order.dto';
import type { VerifyPaymentDto } from './dto/verify-payment.dto';

const RECENT_PAYMENTS = 20;

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly razorpay: RazorpayClient,
    private readonly apply: BillingApplyService,
  ) {}

  async status(user: JwtPayload, now = new Date()) {
    const [org, sub, active, payments, total, lastPaid] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: user.orgId }, select: { plan: true } }),
      this.prisma.subscription.findUnique({ where: { orgId: user.orgId }, select: { plan: true, status: true, currentPeriodEnd: true } }),
      this.prisma.employee.count({ where: { orgId: user.orgId, isActive: true } }),
      this.prisma.billingPayment.findMany({
        where: { orgId: user.orgId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: RECENT_PAYMENTS,
        select: { id: true, plan: true, months: true, amount: true, currency: true, status: true, paidAt: true, periodEnd: true, failureReason: true, createdAt: true, invoice: { select: { id: true, number: true } } },
      }),
      this.prisma.billingPayment.count({ where: { orgId: user.orgId } }),
      this.prisma.billingPayment.findFirst({
        where: { orgId: user.orgId, status: 'PAID' },
        orderBy: [{ periodEnd: 'desc' }, { id: 'desc' }],
        select: { periodEnd: true },
      }),
    ]);
    if (!org) throw new NotFoundException('Organization not found');
    const trialing = sub?.status === TRIAL_STATUS;
    // Only a period paid online ends by itself; plans set by a super admin have no end to show.
    const expiresAt = sub?.status === 'active' ? lastPaid?.periodEnd ?? null : null;
    return {
      enabled: this.razorpay.enabled,
      keyId: this.razorpay.enabled ? this.razorpay.keyId : null,
      plan: org.plan,
      subscription: sub,
      currency: CURRENCY,
      months: BILLING_MONTHS,
      gstPercent: GST_PERCENT,
      plans: PAID_PLANS.map((plan) => ({ plan, monthly: MONTHLY_PRICE_PAISE[plan], refusal: purchaseRefusal(plan, org.plan, trialing, active) })),
      payments: payments.map(({ invoice, ...p }) => ({ ...p, ...gstSplit(p.amount), invoiceId: invoice?.id ?? null, invoiceNumber: invoice?.number ?? null })),
      totalPayments: total,
      expiresAt,
      inGrace: inGrace(expiresAt, now),
      expiryWarning: expiryWarning(expiresAt, now),
      graceDays: GRACE_DAYS,
    };
  }

  async createOrder(dto: CreateOrderDto, user: JwtPayload) {
    if (!this.razorpay.enabled) throw new ServiceUnavailableException(PAYMENTS_OFF);
    const plan = dto.plan as PaidPlan;
    const months = dto.months as BillingMonths;
    const [org, sub, active, payer] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: user.orgId }, select: { name: true, plan: true } }),
      this.prisma.subscription.findUnique({ where: { orgId: user.orgId }, select: { status: true } }),
      this.prisma.employee.count({ where: { orgId: user.orgId, isActive: true } }),
      user.employeeId
        ? this.prisma.employee.findFirst({ where: { id: user.employeeId, orgId: user.orgId }, select: { firstName: true, lastName: true, phone: true } })
        : null,
    ]);
    if (!org) throw new NotFoundException('Organization not found');
    const refusal = purchaseRefusal(plan, org.plan, sub?.status === TRIAL_STATUS, active);
    if (refusal) throw new BadRequestException(refusal);

    const amount = amountFor(plan, months);
    const order = await this.razorpay.createOrder({
      amount,
      currency: CURRENCY,
      receipt: `monja-${Date.now().toString(36)}`,
      notes: { orgId: user.orgId, plan, months: String(months), userId: user.sub },
    });
    await this.prisma.billingPayment.create({
      data: { orgId: user.orgId, plan, months, amount, currency: CURRENCY, razorpayOrderId: order.id, createdById: user.sub },
    });
    return {
      orderId: order.id,
      amount,
      ...gstSplit(amount),
      currency: CURRENCY,
      keyId: this.razorpay.keyId,
      plan,
      months,
      companyName: org.name,
      prefill: {
        name: payer ? `${payer.firstName} ${payer.lastName}`.trim() : '',
        email: user.email,
        contact: payer?.phone ?? '',
      },
    };
  }

  async verify(dto: VerifyPaymentDto, user: JwtPayload) {
    if (!this.razorpay.enabled) throw new ServiceUnavailableException(PAYMENTS_OFF);
    if (!checkoutSignatureValid(dto.orderId, dto.paymentId, dto.signature, this.razorpay.keySecret)) {
      throw new BadRequestException('The payment could not be confirmed. If money was taken, it will be applied within a few minutes or refunded.');
    }
    await this.apply.markPaid(dto.orderId, dto.paymentId, 'checkout', user.orgId);
    return this.status(user);
  }

  /** Razorpay retries anything but a 2xx, so orders this app didn't create are acknowledged and ignored. */
  async webhook(rawBody: Buffer | undefined, signature: string | undefined): Promise<{ ok: true; handled: string }> {
    const secret = this.razorpay.webhookSecret;
    if (!secret) throw new ServiceUnavailableException('Webhook secret is not configured');
    if (!rawBody || !webhookSignatureValid(rawBody, signature ?? '', secret)) throw new BadRequestException('Invalid signature');

    const e = parseWebhook(rawBody);
    if (!e) throw new BadRequestException('Invalid body');
    if (!e.orderId || !e.paymentId) return { ok: true, handled: 'ignored' };
    if (e.event === 'payment.failed') return { ok: true, handled: (await this.apply.markFailed(e.orderId, e.reason)) ? 'failed' : 'ignored' };
    if (e.event !== 'payment.captured' && e.event !== 'order.paid') return { ok: true, handled: 'ignored' };
    const { orderId, paymentId } = e;

    const row = await this.prisma.billingPayment.findUnique({ where: { razorpayOrderId: orderId }, select: { amount: true, currency: true } });
    if (!row) return { ok: true, handled: 'ignored' };
    if (row.amount !== e.amount || row.currency !== e.currency) {
      this.logger.warn(`Razorpay ${e.event} for order ${orderId} has amount ${String(e.amount)} ${String(e.currency)}, expected ${row.amount} ${row.currency}; not applied`);
      return { ok: true, handled: 'mismatch' };
    }
    const { applied } = await this.apply.markPaid(orderId, paymentId, 'webhook');
    return { ok: true, handled: applied ? 'paid' : 'already-paid' };
  }
}
