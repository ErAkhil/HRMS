import type { Invoice, InvoiceParty } from "@/lib/actions/billing-invoice";

const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—";

function Party({ heading, party }: Readonly<{ heading: string; party: InvoiceParty }>) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{heading}</p>
      <p className="mt-1 font-semibold">{party.name}</p>
      {party.address && <p className="whitespace-pre-line text-sm">{party.address}</p>}
      <p className="mt-1 text-sm">GSTIN: {party.gstin ?? "Unregistered"}</p>
      {party.stateCode && <p className="text-sm">State: {party.stateName ?? ""} ({party.stateCode})</p>}
    </div>
  );
}

function Row({ label, value, strong = false }: Readonly<{ label: string; value: string; strong?: boolean }>) {
  return (
    <tr className={strong ? "bg-gray-50 font-bold" : ""}>
      <td colSpan={2} className="border-b border-gray-200 px-3 py-2 text-right">{label}</td>
      <td className="border-b border-gray-200 px-3 py-2 text-right">{value}</td>
    </tr>
  );
}

export function InvoiceSheet({ invoice, title }: Readonly<{ invoice: Invoice; title: string }>) {
  const half = invoice.gstPercent / 2;
  const intraState = invoice.igst === 0;
  return (
    <article className="invoice-sheet mx-auto w-full max-w-[210mm] rounded-lg border border-gray-3 bg-white p-[14mm] text-[14px] leading-relaxed text-black shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-gray-300 pb-4">
        <div>
          <p className="text-2xl font-semibold">{title}</p>
          {!invoice.isTaxInvoice && <p className="text-sm text-gray-600">Not a tax invoice: no GST input credit can be claimed on it.</p>}
        </div>
        <div className="text-right text-sm">
          <p><span className="text-gray-500">{invoice.isTaxInvoice ? "Invoice no." : "Receipt no."}</span> <span className="font-semibold">{invoice.number}</span></p>
          <p><span className="text-gray-500">Date</span> {day(invoice.issuedAt)}</p>
          {invoice.placeOfSupply.code && <p><span className="text-gray-500">Place of supply</span> {invoice.placeOfSupply.name} ({invoice.placeOfSupply.code})</p>}
        </div>
      </header>

      <div className="grid gap-6 border-b border-gray-300 py-4 sm:grid-cols-2">
        <Party heading="Supplier" party={invoice.seller} />
        <Party heading="Billed to" party={invoice.buyer} />
      </div>

      <table className="mt-4 w-full border-collapse text-sm">
        <thead>
          <tr className="bg-gray-100 text-left text-xs uppercase tracking-wide">
            <th className="px-3 py-2">Description</th>
            <th className="px-3 py-2">SAC</th>
            <th className="px-3 py-2 text-right">Taxable value</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border-b border-gray-200 px-3 py-2">{invoice.description}</td>
            <td className="border-b border-gray-200 px-3 py-2">{invoice.sac}</td>
            <td className="border-b border-gray-200 px-3 py-2 text-right">{rupees(invoice.taxable)}</td>
          </tr>
          {intraState ? (
            <>
              <Row label={`CGST ${half}%`} value={rupees(invoice.cgst)} />
              <Row label={`SGST ${half}%`} value={rupees(invoice.sgst)} />
            </>
          ) : (
            <Row label={`IGST ${invoice.gstPercent}%`} value={rupees(invoice.igst)} />
          )}
          <Row label="Total" value={rupees(invoice.total)} strong />
        </tbody>
      </table>

      <p className="mt-3 text-sm"><span className="text-gray-500">Amount in words:</span> {invoice.amountInWords}</p>

      <footer className="mt-6 space-y-1 border-t border-gray-300 pt-4 text-sm">
        <p>
          Paid via Razorpay{invoice.razorpayPaymentId ? ` (payment id ${invoice.razorpayPaymentId})` : ""} on {day(invoice.paidAt ?? invoice.issuedAt)}.
        </p>
        <p>Tax is not payable on reverse charge.</p>
        <p className="text-gray-500">This is a computer-generated document and needs no signature.</p>
      </footer>
    </article>
  );
}
