"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { Pagination } from "@/components/ui/pagination";
import type { IssuedLetterItem, LetterTemplate } from "@/lib/actions/documents";
import type { Page } from "@/lib/paging";
import { LetterList } from "../../_components/letter-list";
import { PersonSearch } from "../../_components/person-search";
import { IssueForm } from "./issue-form";
import { TemplatesSection } from "./templates-section";
import { lettersHref, type LetterFilters } from "./letters-href";

interface Props {
  templates: LetterTemplate[] | null;
  issued: Page<IssuedLetterItem> | null;
  filters: LetterFilters;
}

function emptyText(issued: Page<IssuedLetterItem> | null, filters: LetterFilters) {
  if (!issued) return "Couldn't load issued letters. Please try again.";
  if (filters.employeeId) return "No letters have been issued to this person yet.";
  return "No letters issued yet. Use the form above to issue the first one.";
}

export function LettersClient({ templates, issued, filters }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast(4000);
  const [isPending, startTransition] = useTransition();
  const selected = filters.employeeId ? { id: filters.employeeId, name: filters.who || "Chosen employee" } : null;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">HR letters</h1>
          <p className="mt-0.5 text-muted">Templates, issuing and the record of every letter sent</p>
        </div>
        <Link href="/documents" className="btn-secondary">Back to documents</Link>
      </div>

      <TemplatesSection templates={templates} onMessage={setToast} onChanged={() => router.refresh()} />

      <section className="card card-p">
        <h2 className="section-title mb-4">Issue a letter</h2>
        <IssueForm templates={templates ?? []} onMessage={setToast} />
      </section>

      <section className="card overflow-hidden" aria-busy={isPending}>
        <div className="divider p-5">
          <h2 className="section-title">Issued letters</h2>
          <p className="text-muted">{issued ? `${issued.total} letter${issued.total === 1 ? "" : "s"}` : "Not loaded"}</p>
          <div className="mt-4 max-w-md">
            <PersonSearch
              inputId="letters-employee"
              label="Employee"
              selected={selected}
              onSelect={(person) => startTransition(() => router.push(lettersHref({ employeeId: person?.id, who: person?.name }), { scroll: false }))}
              emptyText="Everyone"
            />
          </div>
        </div>
        <LetterList letters={issued?.items ?? []} emptyText={emptyText(issued, filters)} showEmployee />
        {issued && <div className="px-4"><Pagination page={issued.page} pageSize={issued.pageSize} total={issued.total} hrefFor={(page) => lettersHref({ ...filters, page })} /></div>}
      </section>

      <Toast message={toast} />
    </div>
  );
}
