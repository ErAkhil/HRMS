"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBillingOrder, verifyBillingPayment, type BillingMonths, type PaidPlanName } from "@/lib/actions/billing";
import { runAction } from "@/lib/run-action";

type CheckoutSuccess = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type CheckoutFailure = { error?: { description?: string } };
type CheckoutOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { name?: string; email?: string; contact?: string };
  notes: Record<string, string>;
  theme: { color: string };
  handler: (res: CheckoutSuccess) => void;
  modal: { ondismiss: () => void };
};
type CheckoutInstance = { open: () => void; on: (event: "payment.failed", cb: (res: CheckoutFailure) => void) => void };

declare global {
  interface Window {
    Razorpay?: new (options: CheckoutOptions) => CheckoutInstance;
  }
}

const LABELS: Record<PaidPlanName, string> = { PRO: "Pro", PRO_PLUS: "Pro+", PRO_MAX: "Pro Max" };

/** Starts a Razorpay payment for a plan. The amount comes from the order the API created, never from this page. */
export function usePlanCheckout(notify: (message: string) => void) {
  const router = useRouter();
  const [busy, setBusy] = useState<PaidPlanName | null>(null);

  async function confirm(res: CheckoutSuccess, plan: PaidPlanName) {
    const outcome = await runAction(() => verifyBillingPayment({ orderId: res.razorpay_order_id, paymentId: res.razorpay_payment_id, signature: res.razorpay_signature }));
    setBusy(null);
    if (!outcome.ok) {
      notify(`${outcome.message} Your payment is safe: if it went through, your plan updates within a few minutes.`);
      router.refresh();
      return;
    }
    notify(`Payment received. You are now on ${LABELS[plan]}.`);
    router.refresh();
  }

  async function pay(plan: PaidPlanName, months: BillingMonths) {
    if (!window.Razorpay) {
      notify("The payment window is still loading. Try again in a moment.");
      return;
    }
    setBusy(plan);
    const outcome = await runAction(() => createBillingOrder({ plan, months }));
    if (!outcome.ok) {
      setBusy(null);
      notify(outcome.message);
      return;
    }
    const { order } = outcome.data;
    const checkout = new window.Razorpay({
      key: order.keyId,
      amount: order.amount,
      currency: order.currency,
      name: "Monja HRMS",
      description: `${LABELS[order.plan]} plan, ${order.months} month${order.months === 1 ? "" : "s"} for ${order.companyName}`,
      order_id: order.orderId,
      prefill: order.prefill,
      notes: { plan: order.plan, months: String(order.months) },
      theme: { color: "#4F46E5" },
      handler: (res) => { void confirm(res, order.plan); },
      modal: { ondismiss: () => { setBusy(null); } },
    });
    checkout.on("payment.failed", (res) => {
      notify(res.error?.description ? `Payment failed: ${res.error.description}` : "Payment failed. No money was taken; you can try again.");
    });
    checkout.open();
  }

  return { pay, busy };
}
