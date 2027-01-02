"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import type { PlanName } from "./plan";
import { actionFailure } from "./utils";

const HR = ["SUPER_ADMIN", "HR_ADMIN"] as const;

export type GstState = { code: string; name: string };

export type BillingDetails = {
  billingName: string | null;
  billingAddress: string | null;
  gstin: string | null;
  billingStateCode: string | null;
  orgName: string;
  orgAddress: string | null;
  states: GstState[];
};

export type InvoiceParty = { name: string; gstin: string | null; address: string | null; stateCode: string | null; stateName: string | null };

/** Amounts in paise. Without a seller GSTIN it is a payment receipt, not a tax invoice. */
export type Invoice = {
  id: string;
  paymentId: string;
  number: string;
  issuedAt: string;
  isTaxInvoice: boolean;
  seller: InvoiceParty;
  buyer: InvoiceParty;
  placeOfSupply: GstState;
  sac: string;
  description: string;
  plan: PlanName;
  months: number;
  periodEnd: string | null;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
  gstPercent: number;
  amountInWords: string;
  reverseCharge: false;
  razorpayPaymentId: string | null;
  paidAt: string | null;
};

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const detailsSchema = z.object({
  billingName: z.string().trim().max(200, "Keep the legal name under 200 characters"),
  billingAddress: z.string().trim().max(500, "Keep the address under 500 characters"),
  gstin: z.string().trim().toUpperCase().refine((v) => v === "" || GSTIN.test(v), "Enter a valid 15-character GSTIN"),
  billingStateCode: z.string().trim().max(2),
});

export async function getBillingDetails(): Promise<BillingDetails> {
  await requireRole(...HR);
  return api.get<BillingDetails>("/billing/details");
}

export async function saveBillingDetails(
  data: z.input<typeof detailsSchema>,
): Promise<{ ok: true; details: BillingDetails } | { ok: false; error: string }> {
  await requireRole(...HR);
  const parsed = detailsSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the billing details" };
  let details: BillingDetails;
  try {
    details = await api.patch<BillingDetails>("/billing/details", parsed.data);
  } catch (err) {
    return actionFailure(err, "Could not save the billing details");
  }
  revalidatePath("/upgrade");
  return { ok: true, details };
}

export async function getInvoice(paymentId: string): Promise<Invoice> {
  await requireRole(...HR);
  return api.get<Invoice>(`/billing/invoices/${encodeURIComponent(paymentId)}`);
}
