"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { updateCandidateStage } from "@/lib/actions/recruitment";
import type { CandidateFilters, CandidatePage, CandidateStage, SerializedJobPosting } from "@/lib/actions/recruitment";
import { Pagination } from "@/components/ui/pagination";
import { AddCandidateModal } from "./add-candidate-modal";
import { CandidateFiltersBar } from "./candidate-filters";
import { candidateListHref } from "./candidate-list-href";
import { CANDIDATE_STAGES, stageLabel } from "./stages";
import { runAction } from "@/lib/run-action";

const STAGE_BADGE: Record<CandidateStage, string> = {
  APPLIED:   "rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-medium text-primary-600 dark:bg-primary-900/20 dark:text-primary-300",
  SCREENING: "rounded-full bg-amber-light px-2.5 py-0.5 text-xs font-medium text-amber-dark",
  INTERVIEW: "rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-dark dark:bg-sky-dark/10 dark:text-sky",
  OFFER:     "rounded-full bg-violet-light px-2.5 py-0.5 text-xs font-medium text-violet-dark dark:bg-violet-dark/20 dark:text-violet-300",
  HIRED:     "rounded-full bg-emerald-light px-2.5 py-0.5 text-xs font-medium text-emerald-dark dark:bg-emerald-dark/20 dark:text-emerald",
  REJECTED:  "rounded-full bg-rose-light px-2.5 py-0.5 text-xs font-medium text-rose-dark dark:bg-rose-dark/20 dark:text-rose",
};

interface Props {
  data: CandidatePage;
  filters: CandidateFilters;
  jobs: SerializedJobPosting[];
  activeJob: SerializedJobPosting | null;
}

export function CandidatesClient({ data, filters, jobs, activeJob }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [showModal, setShowModal] = useState(false);
  const [isPending, startTransition] = useTransition();

  const allStages = Object.values(data.stageCounts).reduce((sum, n) => sum + n, 0);

  function handleStageChange(candidateId: string, newStage: CandidateStage) {
    startTransition(async () => {
      const result = await runAction(() => updateCandidateStage(candidateId, newStage));
      if (!result.ok) setToast(result.message);
      router.refresh();
    });
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="flex items-center gap-2 text-muted mb-1">
            <Link href="/recruitment" className="hover:text-primary-600">Recruitment</Link>
            <span>/</span>
            <span>Candidates</span>
          </div>
          <h1 className="page-title">{activeJob ? `Candidates · ${activeJob.title}` : "All Candidates"}</h1>
          <p className="text-muted">
            {allStages} candidate{allStages !== 1 ? "s" : ""} across all stages{filters.search && ` matching “${filters.search}”`}
            {activeJob && (
              <>
                {" · "}
                <Link href="/recruitment/candidates" className="text-primary-600 hover:text-primary-700">Show all positions</Link>
              </>
            )}
          </p>
        </div>
        <button onClick={() => setShowModal(true)} className="btn-primary flex items-center gap-2">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Add Candidate
        </button>
      </div>

      <CandidateFiltersBar filters={filters} stageCounts={data.stageCounts} />

      <div className="card overflow-hidden">
        {data.items.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-dark-5 dark:text-dark-6">No candidates found.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="thead-row">
                  <th className="th">Name</th>
                  <th className="th">Position</th>
                  <th className="th">Source</th>
                  <th className="th">Stage</th>
                  <th className="th">Applied</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((c) => (
                  <tr key={c.id} className="tr-body">
                    <td className="td">
                      <div>
                        <p className="text-body-medium">{c.name}</p>
                        <p className="text-xs text-dark-5 dark:text-dark-6">{c.email}</p>
                      </div>
                    </td>
                    <td className="td text-muted">{c.jobTitle}</td>
                    <td className="td text-muted">{c.source ?? "—"}</td>
                    <td className="td">
                      <select
                        aria-label={`Stage of ${c.name}`}
                        value={c.stage}
                        onChange={(e) => handleStageChange(c.id, e.target.value as CandidateStage)}
                        className={`cursor-pointer border-0 bg-transparent p-0 text-xs font-medium focus:outline-none ${STAGE_BADGE[c.stage]}`}
                        disabled={isPending}
                      >
                        {CANDIDATE_STAGES.map((s) => (
                          <option key={s} value={s}>{stageLabel(s)}</option>
                        ))}
                      </select>
                    </td>
                    <td className="td text-muted">
                      {new Date(c.appliedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} hrefFor={(page) => candidateListHref({ ...filters, page })} />

      {showModal && (
        <AddCandidateModal jobs={jobs} activeJob={activeJob} onClose={() => setShowModal(false)} onAdded={setToast} />
      )}

      <Toast message={toast} />
    </div>
  );
}
