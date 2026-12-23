"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pagination } from "@/components/ui/pagination";
import type { DocumentItem, DocumentsPage } from "@/lib/actions/documents";
import { CATEGORIES, CATEGORY_LABELS, asCategory, asStatus, documentsHref, type HrDocumentFilters } from "./document-options";
import { DocumentTable } from "./document-table";
import { PersonSearch } from "./person-search";

interface Props {
  data: DocumentsPage | null;
  filters: HrDocumentFilters;
  busyId: string | null;
  onDelete: (doc: DocumentItem) => void;
  onVerify: (doc: DocumentItem) => void;
}

function emptyText(data: DocumentsPage | null, filters: HrDocumentFilters) {
  if (!data) return "Couldn't load documents. Please try again.";
  if (filters.employeeId || filters.category || filters.status) return "No documents match these filters.";
  return "Nobody has uploaded a document yet. Upload one for an employee above, or ask people to add theirs.";
}

export function HrDocuments({ data, filters, busyId, onDelete, onVerify }: Readonly<Props>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const go = (next: HrDocumentFilters) => startTransition(() => router.push(documentsHref({ ...next, page: 1 }), { scroll: false }));
  const selected = filters.employeeId ? { id: filters.employeeId, name: filters.who || "Chosen employee" } : null;

  return (
    <section className="card overflow-hidden" aria-busy={isPending}>
      <div className="divider p-5">
        <h2 className="section-title">All employee documents</h2>
        <p className="text-muted">
          {data ? `${data.total} document${data.total === 1 ? "" : "s"}` : "Not loaded"}
          {data ? ` · ${data.unverified} waiting for verification across the company` : ""}
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <PersonSearch
            inputId="filter-employee"
            label="Employee"
            selected={selected}
            onSelect={(person) => go({ ...filters, employeeId: person?.id, who: person?.name })}
            emptyText="Everyone"
          />
          <div>
            <label htmlFor="filter-category" className="label-field">Category</label>
            <select id="filter-category" value={filters.category ?? ""} onChange={(e) => go({ ...filters, category: asCategory(e.target.value) })} className="select-field">
              <option value="">All categories</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="filter-status" className="label-field">Status</label>
            <select id="filter-status" value={filters.status ?? ""} onChange={(e) => go({ ...filters, status: asStatus(e.target.value) })} className="select-field">
              <option value="">Any status</option>
              <option value="unverified">Not verified</option>
              <option value="verified">Verified</option>
            </select>
          </div>
        </div>
      </div>
      <DocumentTable
        documents={data?.items ?? []}
        emptyText={emptyText(data, filters)}
        showOwner
        canDelete={() => true}
        canVerify
        busyId={busyId}
        onDelete={onDelete}
        onVerify={onVerify}
      />
      {data && <div className="px-4"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} hrefFor={(page) => documentsHref({ ...filters, page })} /></div>}
    </section>
  );
}
