import Link from "next/link";
import type { BillingPayment } from "@/lib/actions/billing";
import { formatPaise } from "./format-paise";

const LABELS: Record<BillingPayment["plan"], string> = { BASIC: "Basic", PRO: "Pro", PRO_PLUS: "Pro+", PRO_MAX: "Pro Max" };
const STATUS: Record<BillingPayment["status"], { label: string; badge: string }> = {
  PAID: { label: "Paid", badge: "badge-success" },
  FAILED: { label: "Failed", badge: "badge-error" },
  CREATED: { label: "Not completed", badge: "badge-warning" },
};

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");

export function PaymentHistory({ payments, total }: Readonly<{ payments: BillingPayment[]; total: number }>) {
  if (!payments.length) return null;
  return (
    <section className="card overflow-hidden" aria-label="Payment history">
      <div className="border-b border-gray-2 p-5 dark:border-dark-3">
        <h2 className="font-semibold text-dark dark:text-white">Payment history</h2>
        {total > payments.length && (
          <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">Showing the latest {payments.length} of {total} payments.</p>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-2 bg-gray-1 text-left text-xs font-semibold text-dark-5 dark:border-dark-3 dark:bg-dark-3/50 dark:text-dark-6">
              <th className="px-5 py-3">Date</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">Period</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3 text-right">Of which GST</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Paid until</th>
              <th className="px-4 py-3"><span className="sr-only">Invoice</span></th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id} className="border-b border-gray-2 last:border-0 dark:border-dark-3">
                <td className="px-5 py-3 text-dark dark:text-white">{day(p.paidAt ?? p.createdAt)}</td>
                <td className="px-4 py-3 text-dark dark:text-white">{LABELS[p.plan]}</td>
                <td className="px-4 py-3 text-dark-5 dark:text-dark-6">{p.months} month{p.months === 1 ? "" : "s"}</td>
                <td className="px-4 py-3 text-right font-medium text-dark dark:text-white">{formatPaise(p.amount)}</td>
                <td className="px-4 py-3 text-right text-dark-5 dark:text-dark-6" title={`Taxable value ${formatPaise(p.taxable)}`}>{formatPaise(p.gst)}</td>
                <td className="px-4 py-3">
                  <span className={`badge ${STATUS[p.status].badge}`} title={p.failureReason ?? undefined}>{STATUS[p.status].label}</span>
                </td>
                <td className="px-4 py-3 text-dark-5 dark:text-dark-6">{p.status === "PAID" ? day(p.periodEnd) : "—"}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {p.status === "PAID" && (
                    <Link href={`/upgrade/invoices/${encodeURIComponent(p.id)}`} className="font-medium text-primary-600 hover:underline" title={p.invoiceNumber ?? undefined}>
                      Invoice
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
