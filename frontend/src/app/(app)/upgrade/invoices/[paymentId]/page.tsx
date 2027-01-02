import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { orElse } from "@/lib/or-else";
import { getInvoice } from "@/lib/actions/billing-invoice";
import { PrintButton } from "@/app/(app)/documents/letter/[id]/print-button";
import { InvoiceSheet } from "./invoice-sheet";

export const metadata = { title: "Invoice" };

// Printing shows only the sheet, whatever chrome the app layout puts around it.
const PRINT_CSS = `
@page { size: A4; margin: 14mm; }
@media print {
  body * { visibility: hidden !important; }
  .invoice-sheet, .invoice-sheet * { visibility: visible !important; }
  .invoice-sheet { position: absolute; inset: 0 auto auto 0; width: 100%; margin: 0; padding: 0; box-shadow: none; border: 0; background: #fff; color: #000; }
}`;

export default async function InvoicePage({ params }: Readonly<{ params: Promise<{ paymentId: string }> }>) {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const { paymentId } = await params;
  const invoice = await getInvoice(paymentId.slice(0, 64)).catch(orElse(null));
  if (!invoice) notFound();
  const title = invoice.isTaxInvoice ? "Tax invoice" : "Payment receipt";

  return (
    <div className="page-container">
      <style>{PRINT_CSS}</style>
      <div className="page-header">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href="/upgrade" className="hover:text-primary-600">Upgrade</Link>
            <span>/</span>
            <span>{title}</span>
          </div>
          <h1 className="page-title">{title} {invoice.number}</h1>
        </div>
        <div className="flex gap-2">
          <Link href="/upgrade" className="btn-secondary">Back to billing</Link>
          <PrintButton />
        </div>
      </div>
      <InvoiceSheet invoice={invoice} title={title} />
    </div>
  );
}
