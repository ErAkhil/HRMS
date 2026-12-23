"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { deleteDocument, verifyDocument, type DocumentItem, type DocumentsPage, type IssuedLetterItem, type MyDocuments } from "@/lib/actions/documents";
import type { Page } from "@/lib/paging";
import { documentsHref, type HrDocumentFilters } from "./document-options";
import { DocumentTable } from "./document-table";
import { HrDocuments } from "./hr-documents";
import { LetterList } from "./letter-list";
import { UploadForm } from "./upload-form";

interface Props {
  mine: MyDocuments | null;
  letters: Page<IssuedLetterItem> | null;
  isHr: boolean;
  hr: { data: DocumentsPage | null; filters: HrDocumentFilters } | null;
}

export function DocumentsClient({ mine, letters, isHr, hr }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast(4000);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function run(doc: DocumentItem, action: "delete" | "verify") {
    if (action === "delete" && !window.confirm(`Delete "${doc.name}"? This can't be undone.`)) return;
    setBusyId(doc.id);
    let done = false;
    try {
      const result = await (action === "delete" ? deleteDocument(doc.id) : verifyDocument(doc.id));
      done = result.ok;
      setToast(result.ok ? (action === "delete" ? "Document deleted" : "Document verified") : result.error);
    } catch {
      setToast(`Failed to ${action} the document. Please try again.`);
    } finally {
      setBusyId(null);
      // A removed row can empty the last HR page; step back instead of showing an empty page.
      const emptiesPage = done && hr && hr.data && hr.data.items.length === 1 && hr.data.page > 1
        && (action === "delete" || hr.filters.status === "unverified");
      if (emptiesPage && hr?.data) router.push(documentsHref({ ...hr.filters, page: hr.data.page - 1 }), { scroll: false });
      else router.refresh();
    }
  }

  const onDelete = (doc: DocumentItem) => run(doc, "delete");
  const hasProfile = mine?.hasProfile ?? false;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Documents</h1>
          <p className="mt-0.5 text-muted">Your papers, company policies and HR letters</p>
        </div>
        {isHr && <Link href="/documents/letters" className="btn-secondary">HR letters</Link>}
      </div>

      <section className="card card-p">
        <h2 className="section-title mb-4">Upload a document</h2>
        <UploadForm isHr={isHr} hasProfile={hasProfile} onDone={(message, uploaded) => { setToast(message); if (uploaded) router.refresh(); }} />
      </section>

      {hasProfile && (
        <section className="card overflow-hidden">
          <div className="divider p-5">
            <h2 className="section-title">My documents</h2>
            <p className="text-muted">Only you and HR can see these. You can delete a document until HR verifies it.</p>
          </div>
          <DocumentTable
            documents={mine?.mine ?? []}
            emptyText={mine ? "You haven't uploaded anything yet. Add your ID, address proof or certificates above." : "Couldn't load your documents. Please try again."}
            canDelete={(doc) => isHr || !doc.verifiedAt}
            busyId={busyId}
            onDelete={onDelete}
          />
        </section>
      )}

      <section className="card overflow-hidden">
        <div className="divider p-5">
          <h2 className="section-title">Company documents</h2>
          <p className="text-muted">Policies and handbooks shared with everyone in the company.</p>
        </div>
        <DocumentTable
          documents={mine?.company ?? []}
          emptyText={mine ? (isHr ? "No company documents yet. Choose “The whole company” above to share a policy." : "HR hasn't shared any company documents yet.") : "Couldn't load company documents. Please try again."}
          showStatus={false}
          canDelete={() => isHr}
          busyId={busyId}
          onDelete={onDelete}
        />
      </section>

      {hasProfile && (
        <section className="card overflow-hidden">
          <div className="divider p-5">
            <h2 className="section-title">My letters</h2>
            <p className="text-muted">
              Letters HR has issued to you, ready to print or save as PDF.
              {letters && letters.total > letters.items.length && ` Showing the latest ${letters.items.length} of ${letters.total}.`}
            </p>
          </div>
          <LetterList letters={letters?.items ?? []} emptyText={letters ? "No letters have been issued to you yet." : "Couldn't load your letters. Please try again."} />
        </section>
      )}

      {hr && <HrDocuments data={hr.data} filters={hr.filters} busyId={busyId} onDelete={onDelete} onVerify={(doc) => run(doc, "verify")} />}

      <Toast message={toast} />
    </div>
  );
}
