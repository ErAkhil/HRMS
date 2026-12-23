import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/session";
import { getIssuedLetter } from "@/lib/actions/documents";
import { orElse } from "@/lib/or-else";
import { formatDay } from "../../_components/document-options";
import { PrintButton } from "./print-button";

export const metadata = { title: "Letter" };

// Printing shows only the sheet, whatever chrome the app layout puts around it.
const PRINT_CSS = `
@page { size: A4; margin: 20mm; }
@media print {
  body * { visibility: hidden !important; }
  .letter-sheet, .letter-sheet * { visibility: visible !important; }
  .letter-sheet { position: absolute; inset: 0 auto auto 0; width: 100%; margin: 0; padding: 0; box-shadow: none; border: 0; background: #fff; color: #000; }
}`;

export default async function LetterPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  await requireAuth();
  const { id } = await params;
  const letter = await getIssuedLetter(id).catch(orElse(null));
  if (!letter) notFound();

  return (
    <div className="page-container">
      <style>{PRINT_CSS}</style>
      <div className="page-header">
        <div>
          <h1 className="page-title">{letter.title}</h1>
          <p className="mt-0.5 text-muted">Issued to {letter.employeeName} on {formatDay(letter.issuedAt)}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/documents" className="btn-secondary">Back to documents</Link>
          <PrintButton />
        </div>
      </div>

      <article className="letter-sheet mx-auto w-full max-w-[210mm] rounded-lg border border-gray-3 bg-white p-[20mm] text-[15px] leading-relaxed text-black shadow-sm">
        <header className="mb-8 border-b border-gray-300 pb-4">
          <p className="text-2xl font-semibold">{letter.companyName}</p>
        </header>
        <p className="mb-6 text-right">{formatDay(letter.issuedAt)}</p>
        {/* Plain text only: the body came from a template HR wrote, so it is never rendered as HTML. */}
        <div className="whitespace-pre-wrap break-words">{letter.body}</div>
        <footer className="mt-16">
          <div className="w-56 border-t border-gray-500 pt-2">
            <p className="font-medium">{letter.issuerName || "Authorised signatory"}</p>
            <p className="text-sm">For {letter.companyName}</p>
          </div>
        </footer>
      </article>
    </div>
  );
}
