"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { Pagination } from "@/components/ui/pagination";
import { approveClaim, cancelClaim, rejectClaim, type ClaimFilters, type ClaimSummary } from "@/lib/actions/reimbursements";
import { ClaimFiltersForm } from "./claim-filters";
import { ClaimStats } from "./claim-stats";
import { ClaimsTable, type ClaimRow } from "./claims-table";
import { SubmitClaimModal } from "./submit-claim-modal";
import { claimsListHref } from "./claims-list-href";

interface Props {
  claims: ClaimRow[];
  paging: { page: number; pageSize: number; total: number };
  summary: ClaimSummary;
  filters: ClaimFilters;
  canDecide: boolean;
  loadFailed: boolean;
  /** YYYY-MM-DD in the company's time zone. */
  today: string;
}

function PageHeading({ onSubmitClick }: Readonly<{ onSubmitClick: () => void }>) {
  return (
    <div className="page-header">
      <div>
        <h1 className="page-title">Reimbursements</h1>
        <p className="mt-0.5 text-muted">Expense claims · Live data</p>
      </div>
      <button onClick={onSubmitClick} className="btn-primary flex items-center gap-2">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
        Submit Claim
      </button>
    </div>
  );
}

function emptyTextFor(loadFailed: boolean, filters: ClaimFilters) {
  if (loadFailed) return "Couldn't load claims. Please try again.";
  return filters.search || filters.status || filters.category ? "No claims match your filters." : "No claims found.";
}

export function ReimbursementsClient({ claims, paging, summary, filters, canDecide, loadFailed, today }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [showModal, setShowModal] = useState(false);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [editing, setEditing] = useState<ClaimRow | null>(null);

  async function handleWithdraw(claim: ClaimRow) {
    if (!window.confirm(`Withdraw your ${claim.category.toLowerCase()} claim of ₹${claim.amount.toLocaleString("en-IN")}? It will be removed.`)) return;
    setDeciding(claim.id);
    try {
      const result = await cancelClaim(claim.id);
      setToast(result.ok ? "Claim withdrawn" : result.error);
    } catch {
      setToast("Failed to withdraw claim. Please try again.");
    } finally {
      setDeciding(null);
      router.refresh();
    }
  }

  function handleSubmitted() {
    setShowModal(false);
    setEditing(null);
    if (paging.page > 1) router.push(claimsListHref({ ...filters, page: 1 }), { scroll: false });
    else router.refresh();
  }

  async function handleDecide(id: string, decision: "approve" | "reject") {
    setDeciding(id);
    let decided = false;
    try {
      const result = await (decision === "approve" ? approveClaim(id) : rejectClaim(id));
      decided = result.ok;
      const done = decision === "approve" ? "Claim approved" : "Claim rejected";
      setToast(result.ok ? done : result.error);
    } catch {
      setToast(`Failed to ${decision} claim. Please try again.`);
    } finally {
      setDeciding(null);
      // A decided claim leaves the pending list; when it was the last row here, the page itself is gone.
      const emptiesPage = decided && filters.status === "PENDING" && claims.length === 1 && paging.page > 1;
      if (emptiesPage) router.push(claimsListHref({ ...filters, page: paging.page - 1 }), { scroll: false });
      else router.refresh();
    }
  }

  return (
    <div className="page-container">
      <PageHeading onSubmitClick={() => setShowModal(true)} />

      <ClaimStats summary={summary} />

      <div className="card overflow-hidden">
        <div className="page-header divider p-5">
          <div>
            <h3 className="section-title">All Claims</h3>
            <p className="text-muted">{paging.total} result{paging.total === 1 ? "" : "s"}</p>
          </div>
          <ClaimFiltersForm filters={filters} />
        </div>

        {claims.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-dark-5 dark:text-dark-6">{emptyTextFor(loadFailed, filters)}</div>
        ) : (
          <ClaimsTable claims={claims} canDecide={canDecide} deciding={deciding} onDecide={handleDecide} onEdit={setEditing} onWithdraw={handleWithdraw} />
        )}

        <div className="px-4"><Pagination {...paging} hrefFor={(page) => claimsListHref({ ...filters, page })} /></div>
      </div>

      {showModal && <SubmitClaimModal today={today} onClose={() => setShowModal(false)} onSubmitted={handleSubmitted} onMessage={setToast} />}
      {editing && <SubmitClaimModal key={editing.id} claim={editing} today={today} onClose={() => setEditing(null)} onSubmitted={handleSubmitted} onMessage={setToast} />}

      <Toast message={toast} />
    </div>
  );
}
