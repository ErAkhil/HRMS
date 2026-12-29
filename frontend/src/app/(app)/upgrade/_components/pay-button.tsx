"use client";

import { cn } from "@/lib/utils";
import type { BillingMonths, BillingStatus, PaidPlanName } from "@/lib/actions/billing";

export const MONTH_LABELS: Record<BillingMonths, string> = { 1: "1 month", 3: "3 months", 12: "12 months" };

export function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function MonthsPicker({ months, options, onChange }: Readonly<{ months: BillingMonths; options: BillingMonths[]; onChange: (m: BillingMonths) => void }>) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2" role="radiogroup" aria-label="Billing period">
      <span className="text-xs font-medium text-dark-5 dark:text-dark-6">Pay for</span>
      {options.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={months === m}
          onClick={() => onChange(m)}
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
            months === m
              ? "border-primary-600 bg-primary-600 text-white"
              : "border-gray-3 text-dark-5 hover:border-primary-600 dark:border-dark-3 dark:text-dark-6",
          )}
        >
          {MONTH_LABELS[m]}
        </button>
      ))}
    </div>
  );
}

/** The amount shown is the API's price; the order the API creates decides what is charged. */
export function PayButton({ offer, months, gstPercent, renew, busy, disabled, onPay }: Readonly<{
  offer: BillingStatus["plans"][number];
  months: BillingMonths;
  gstPercent: number;
  renew: boolean;
  busy: boolean;
  disabled: boolean;
  onPay: (plan: PaidPlanName) => void;
}>) {
  const amount = offer.monthly * months;
  const total = formatPaise(amount);
  // Display only; the API works out the same split for the order and the payment history.
  const gst = amount - Math.round((amount * 100) / (100 + gstPercent));
  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => onPay(offer.plan)}
        disabled={disabled || !!offer.refusal}
        className={cn(
          "w-full rounded-lg py-2 text-sm font-semibold transition-colors",
          offer.refusal
            ? "bg-gray-1 text-dark-5/50 cursor-not-allowed dark:bg-dark-3/50 dark:text-dark-6/50"
            : "bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-60",
        )}
      >
        {busy ? "Opening payment…" : `${renew ? "Renew" : "Pay"} ${total}`}
      </button>
      <p className="mt-1.5 text-center text-[11px] text-dark-5 dark:text-dark-6">
        {offer.refusal ?? `${MONTH_LABELS[months]}, includes ${formatPaise(gst)} GST (${gstPercent}%). Card, UPI or netbanking`}
      </p>
    </div>
  );
}
