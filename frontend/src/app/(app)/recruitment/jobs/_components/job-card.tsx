import Link from "next/link";
import type { SerializedJobPosting } from "@/lib/actions/recruitment";

export type JobRow = SerializedJobPosting & { daysOpen: number };

const DEPT_BADGE: Record<string, string> = {
  Engineering: "badge bg-primary-50 text-primary-600 dark:bg-primary-900/20 dark:text-primary-300",
  Product: "badge-ai",
  Sales: "badge-success",
  HR: "badge-warning",
  Finance: "badge-info",
  Marketing: "badge-error",
};

interface Props {
  job: JobRow;
  isPending: boolean;
  onEdit: () => void;
  onSetOpen: (isActive: boolean) => void;
}

export function JobCard({ job, isPending, onEdit, onSetOpen }: Readonly<Props>) {
  return (
    <div className="card-p flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold leading-snug text-dark dark:text-white">{job.title}</h3>
        <span className={`shrink-0 ${DEPT_BADGE[job.department] ?? "badge-gray"}`}>{job.department}</span>
      </div>

      <div className="flex items-center gap-3 text-xs text-dark-5 dark:text-dark-6">
        <span>{job.location}</span>
        <span className="font-medium text-primary-600 dark:text-primary-400">{job.type}</span>
      </div>

      {job.description && <p className="line-clamp-2 text-xs text-dark-5 dark:text-dark-6">{job.description}</p>}

      <div className="mt-auto flex items-center gap-6 border-t border-gray-3 pt-3 dark:border-dark-3">
        <div>
          <p className="text-base font-bold text-dark dark:text-white">{job.candidateCount}</p>
          <p className="text-muted">Applications</p>
        </div>
        <div>
          <p className="text-base font-bold text-dark dark:text-white">{job.daysOpen}d</p>
          <p className="text-muted">{job.isActive ? "Open" : "Was open"}</p>
        </div>
        <span className={`ml-auto ${job.isActive ? "badge-success" : "badge-error"}`}>{job.isActive ? "Active" : "Closed"}</span>
      </div>

      <div className="flex gap-2">
        <Link href={`/recruitment/candidates?jobId=${job.id}`} className="btn-primary flex-1 py-2 text-center text-xs">
          View Applications
        </Link>
        <button type="button" onClick={onEdit} disabled={isPending} aria-label={`Edit ${job.title}`} className="btn-secondary py-2 text-xs disabled:opacity-60">
          Edit
        </button>
        <button
          type="button"
          onClick={() => onSetOpen(!job.isActive)}
          disabled={isPending}
          aria-label={`${job.isActive ? "Close" : "Reopen"} ${job.title}`}
          className="btn-secondary py-2 text-xs disabled:opacity-60"
        >
          {job.isActive ? "Close" : "Reopen"}
        </button>
      </div>
    </div>
  );
}
