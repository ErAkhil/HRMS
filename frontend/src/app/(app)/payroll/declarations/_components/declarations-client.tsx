"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { Pagination } from "@/components/ui/pagination";
import {
  SECTION_LABELS, STATUS_BADGE, fyLabel, rupees,
  type DeclarationFilters, type DeclarationReviewItem, type DeclarationsPage, type DeclarationStatus,
} from "@/lib/actions/tax-types";
import { DeclarationFiltersForm } from "./declaration-filters";
import { ReviewModal } from "./review-modal";
import { declarationsHref } from "./declarations-href";

interface Props {
  data: DeclarationsPage;
  filters: DeclarationFilters;
  currentFy: number;
  ownEmployeeId: string | null;
  loadFailed: boolean;
}

const COUNT_LABELS: { status: DeclarationStatus; label: string }[] = [
  { status: "SUBMITTED", label: "Waiting for review" },
  { status: "APPROVED", label: "Approved" },
  { status: "REJECTED", label: "Rejected" },
];

function emptyText(loadFailed: boolean, filters: DeclarationFilters) {
  if (loadFailed) return "Couldn't load declarations. Please try again.";
  if (filters.search || filters.status) return "No declarations match your filters.";
  return `Nobody has declared anything for ${fyLabel(filters.fy)} yet. People on the old regime add declarations from My tax.`;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function DeclarationsClient({ data, filters, currentFy, ownEmployeeId, loadFailed }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [reviewing, setReviewing] = useState<DeclarationReviewItem | null>(null);

  function handleDone(message: string) {
    setReviewing(null);
    setToast(message);
    // A decided item leaves a "waiting" list; when it was the last row here, the page itself is gone.
    const emptiesPage = filters.status === "SUBMITTED" && data.items.length === 1 && data.page > 1;
    if (emptiesPage) router.push(declarationsHref({ ...filters, page: data.page - 1 }), { scroll: false });
    else router.refresh();
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {COUNT_LABELS.map(({ status, label }) => (
          <Link key={status} href={declarationsHref({ fy: filters.fy, status })} scroll={false}
            className={`rounded-lg border px-3 py-2 text-sm ${filters.status === status ? "border-primary-600 text-primary-600" : "border-gray-3 text-dark dark:border-dark-3 dark:text-white"}`}>
            {label}: <span className="font-semibold">{data.counts[status]}</span>
          </Link>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="page-header divider p-5">
          <div>
            <h3 className="section-title">{fyLabel(filters.fy)}</h3>
            <p className="text-muted">{data.total} result{data.total === 1 ? "" : "s"}</p>
          </div>
          <DeclarationFiltersForm filters={filters} currentFy={currentFy} />
        </div>

        {data.items.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-dark-5 dark:text-dark-6">{emptyText(loadFailed, filters)}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="thead-row">
                  <th className="th">Employee</th>
                  <th className="th">Section</th>
                  <th className="th text-right">Declared</th>
                  <th className="th text-right">Approved</th>
                  <th className="th">Proof</th>
                  <th className="th">Submitted</th>
                  <th className="th">Status</th>
                  <th className="th" />
                </tr>
              </thead>
              <tbody>
                {data.items.map((d) => (
                  <tr key={d.id} className="tr-body">
                    <td className="td">
                      <p className="font-medium text-dark dark:text-white">{d.employee.name}</p>
                      <p className="text-xs text-dark-5 dark:text-dark-6">{d.employee.employeeCode}</p>
                    </td>
                    <td className="td">
                      <p>{SECTION_LABELS[d.section]}</p>
                      {d.description && <p className="max-w-[220px] truncate text-xs text-dark-5 dark:text-dark-6" title={d.description}>{d.description}</p>}
                    </td>
                    <td className="td text-right font-semibold">{rupees(d.amount)}</td>
                    <td className="td text-right">{d.approvedAmount == null ? "—" : rupees(d.approvedAmount)}</td>
                    <td className="td">
                      {d.documentId ? (
                        <a href={`/api/documents/${encodeURIComponent(d.documentId)}`} target="_blank" rel="noopener noreferrer" className="text-primary-600 hover:underline">
                          {d.documentName ?? "Open"}
                        </a>
                      ) : <span className="text-dark-5 dark:text-dark-6">None</span>}
                    </td>
                    <td className="td text-dark-5 dark:text-dark-6">{day(d.createdAt)}</td>
                    <td className="td">
                      <span className={STATUS_BADGE[d.status]}>{d.status === "SUBMITTED" ? "Waiting" : d.status.charAt(0) + d.status.slice(1).toLowerCase()}</span>
                      {d.reviewNote && <p className="mt-1 max-w-[180px] truncate text-xs text-dark-5 dark:text-dark-6" title={d.reviewNote}>{d.reviewNote}</p>}
                    </td>
                    <td className="td text-right">
                      {d.employee.id === ownEmployeeId ? (
                        <span className="text-xs text-dark-5 dark:text-dark-6">Your own</span>
                      ) : (
                        <button onClick={() => setReviewing(d)} className="btn-secondary btn-sm">
                          {d.status === "SUBMITTED" ? "Review" : "Change"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-4"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} hrefFor={(page) => declarationsHref({ ...filters, page })} /></div>
      </div>

      {reviewing && <ReviewModal key={reviewing.id} item={reviewing} onClose={() => setReviewing(null)} onDone={handleDone} />}
      <Toast message={toast} />
    </>
  );
}
