"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import type { PlanName } from "./plan";
import { actionFailure } from "./utils";

export type PaidPlanName = Exclude<PlanName, "BASIC">;
export type BillingMonths = 1 | 3 | 12;

export type BillingPayment = {
  id: string;
  plan: PlanName;
  months: number;
  /** In paise, GST included; taxable + gst = amount. */
  amount: number;
  taxable: number;
  gst: number;
  currency: string;
  status: "CREATED" | "PAID" | "FAILED";
  paidAt: string | null;
  periodEnd: string | null;
  failureReason: string | null;
  createdAt: string;
  /** Set once the payment is PAID. */
  invoiceId: string | null;
  invoiceNumber: string | null;
};

export type BillingStatus = {
  enabled: boolean;
  keyId: string | null;
  plan: PlanName;
  subscription: { plan: PlanName; status: string; currentPeriodEnd: string } | null;
  currency: string;
  months: BillingMonths[];
  /** Prices include GST at this rate. */
  gstPercent: number;
  /** Monthly price in paise, GST included; refusal says why this company can't buy it here. */
  plans: { plan: PaidPlanName; monthly: number; refusal: string | null }[];
  payments: BillingPayment[];
  totalPayments: number;
  /** End of the period paid online; null when the plan was not paid online or has ended. */
  expiresAt: string | null;
  /** Past expiresAt but not yet lowered. */
  inGrace: boolean;
  /** Within a week of expiresAt, or in the grace. */
  expiryWarning: boolean;
  graceDays: number;
};

export type BillingOrder = {
  orderId: string;
  amount: number;
  taxable: number;
  gst: number;
  currency: string;
  keyId: string;
  plan: PaidPlanName;
  months: BillingMonths;
  companyName: string;
  prefill: { name: string; email: string; contact: string };
};

const orderSchema = z.object({ plan: z.enum(["PRO", "PRO_PLUS", "PRO_MAX"]), months: z.union([z.literal(1), z.literal(3), z.literal(12)]) });
const verifySchema = z.object({ orderId: z.string().min(1).max(64), paymentId: z.string().min(1).max(64), signature: z.string().min(1).max(128) });

/** Null for anyone but HR and super admins, or when it can't be loaded: the page then keeps billing by email. */
export async function getBillingStatus(): Promise<BillingStatus | null> {
  const user = await requireAuth();
  if (user.role !== "HR_ADMIN" && user.role !== "SUPER_ADMIN") return null;
  try {
    return await api.get<BillingStatus>("/billing/status");
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}

export async function createBillingOrder(data: z.infer<typeof orderSchema>): Promise<{ ok: true; order: BillingOrder } | { ok: false; error: string }> {
  await requireRole("HR_ADMIN", "SUPER_ADMIN");
  const parsed = orderSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Choose a plan and a billing period." };
  try {
    return { ok: true, order: await api.post<BillingOrder>("/billing/orders", parsed.data) };
  } catch (err) {
    return actionFailure(err, "Could not start the payment");
  }
}

export async function verifyBillingPayment(data: z.infer<typeof verifySchema>): Promise<{ ok: true; status: BillingStatus } | { ok: false; error: string }> {
  await requireRole("HR_ADMIN", "SUPER_ADMIN");
  const parsed = verifySchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "The payment answer was incomplete." };
  let status: BillingStatus;
  try {
    status = await api.post<BillingStatus>("/billing/verify", parsed.data);
  } catch (err) {
    return actionFailure(err, "Could not confirm the payment");
  }
  revalidatePath("/upgrade");
  return { ok: true, status };
}
