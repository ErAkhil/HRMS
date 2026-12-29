import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Plan } from '@prisma/client';
import { PLAN_RANK } from '../plan/plan.service';
import { SEAT_LIMITS, planName } from '../plan/seat-limits.logic';

export type PaidPlan = Exclude<Plan, 'BASIC'>;

/** Monthly price of each paid plan in paise, GST included. The upgrade and pricing pages show the same numbers. */
export const MONTHLY_PRICE_PAISE: Record<PaidPlan, number> = { PRO: 249_900, PRO_PLUS: 499_900, PRO_MAX: 899_900 };
export const PAID_PLANS = Object.keys(MONTHLY_PRICE_PAISE) as PaidPlan[];
export const BILLING_MONTHS = [1, 3, 12] as const;
export type BillingMonths = (typeof BILLING_MONTHS)[number];
export const CURRENCY = 'INR';

export function amountFor(plan: PaidPlan, months: BillingMonths): number {
  return MONTHLY_PRICE_PAISE[plan] * months;
}

/** Prices include GST at this rate (18% on software services; a CA should confirm it and the SAC code for invoices). */
export const GST_PERCENT = 18;

/** Splits a GST-inclusive amount in paise into the taxable value and the GST inside it; the two always add up to the amount. */
export function gstSplit(inclusivePaise: number): { taxable: number; gst: number } {
  const taxable = Math.round((inclusivePaise * 100) / (100 + GST_PERCENT));
  return { taxable, gst: inclusivePaise - taxable };
}

export function rupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function sameHex(expected: string, given: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(given, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

const hmac = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');

/** The signature Razorpay Checkout returns after a payment: HMAC-SHA256 of "order_id|payment_id". */
export function checkoutSignatureValid(orderId: string, paymentId: string, signature: string, secret: string): boolean {
  if (!secret || !signature) return false;
  return sameHex(hmac(secret, `${orderId}|${paymentId}`), signature);
}

/** The X-Razorpay-Signature header: HMAC-SHA256 of the exact bytes received, so the body must not be re-serialised. */
export function webhookSignatureValid(rawBody: Buffer, signature: string, secret: string): boolean {
  if (!secret || !signature || !rawBody.length) return false;
  return sameHex(hmac(secret, rawBody), signature);
}

export function addMonths(from: Date, months: number): Date {
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

/**
 * A renewal adds to time already paid for on the same or a higher plan; anything else (first payment, an upgrade,
 * a lapsed plan, time left over from a trial) starts today.
 */
export function periodEndAfter(now: Date, plan: PaidPlan, months: number, paidUntil: { plan: Plan; end: Date } | null): Date {
  const extend = paidUntil && paidUntil.end > now && PLAN_RANK[paidUntil.plan] >= PLAN_RANK[plan];
  return addMonths(extend ? paidUntil.end : now, months);
}

/** The plan a company ends up on: a trial gives way to what was paid for; a higher plan set by an admin stays. */
export function planAfterPayment(current: Plan, paid: PaidPlan, trialing: boolean): Plan {
  if (trialing) return paid;
  return PLAN_RANK[current] > PLAN_RANK[paid] ? current : paid;
}

/** Why a company can't buy this plan, or null. Downgrades are arranged with us; a plan must fit everyone active. */
export function purchaseRefusal(plan: PaidPlan, current: Plan, trialing: boolean, activeEmployees: number): string | null {
  if (!trialing && PLAN_RANK[plan] < PLAN_RANK[current]) {
    return `You are on ${planName(current)}. To move to a lower plan, email sales@monja.app.`;
  }
  const limit = SEAT_LIMITS[plan];
  if (limit !== null && activeEmployees > limit) {
    return `${planName(plan)} includes ${limit} employees and you have ${activeEmployees} active. Choose a larger plan.`;
  }
  return null;
}

export type WebhookEvent = { event: string; orderId: string; paymentId: string; amount: unknown; currency: unknown; reason: string };

/** The fields this app uses from a Razorpay payment event; null when the body is not JSON. */
export function parseWebhook(rawBody: Buffer): WebhookEvent | null {
  let body: { event?: unknown; payload?: { payment?: { entity?: Record<string, unknown> } } };
  try {
    body = JSON.parse(rawBody.toString('utf8')) as typeof body;
  } catch {
    return null;
  }
  const p = body?.payload?.payment?.entity ?? {};
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    event: text(body?.event),
    orderId: text(p.order_id),
    paymentId: text(p.id),
    amount: p.amount,
    currency: p.currency,
    reason: text(p.error_description) || 'Payment failed',
  };
}

export function paidDetails(i: { amount: number; months: number; paid: PaidPlan; paymentId: string; from: Plan; to: Plan; periodEnd: Date; trialing: boolean }): string {
  const change = i.from === i.to ? `stays ${planName(i.to)}` : `changed from ${planName(i.from)} to ${planName(i.to)}`;
  return `Paid ${rupees(i.amount)} for ${i.months} month${i.months === 1 ? '' : 's'} of ${planName(i.paid)} (Razorpay ${i.paymentId}). `
    + `Plan ${change}, paid until ${i.periodEnd.toISOString().slice(0, 10)}${i.trialing ? '; trial ended' : ''}.`;
}

export const GRACE_DAYS = 3;
export const WARN_DAYS = 7;
export const EXPIRED_EVENT = 'billing.period_ended';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Paid periods that ended before this moment are past their grace and get lowered. */
export function graceCutoff(now: Date): Date {
  return new Date(now.getTime() - GRACE_DAYS * DAY_MS);
}

export function inGrace(periodEnd: Date | null, now: Date): boolean {
  return !!periodEnd && periodEnd <= now && periodEnd > graceCutoff(now);
}

/** Within a week of the end, or in the grace after it: the Upgrade page warns. */
export function expiryWarning(periodEnd: Date | null, now: Date): boolean {
  return !!periodEnd && periodEnd > graceCutoff(now) && periodEnd.getTime() - now.getTime() <= WARN_DAYS * DAY_MS;
}
