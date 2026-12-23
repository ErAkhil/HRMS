import Link from "next/link";
import type { CandidateFilters, CandidateStage } from "@/lib/actions/recruitment";
import { candidateListHref } from "./candidate-list-href";
import { CANDIDATE_STAGES, stageLabel } from "./stages";

interface Props {
  filters: CandidateFilters;
  stageCounts: Record<CandidateStage, number>;
}

export function CandidateFiltersBar({ filters, stageCounts }: Readonly<Props>) {
  const all = Object.values(stageCounts).reduce((sum, n) => sum + n, 0);
  const tabs = [
    { stage: undefined, label: "All", count: all },
    ...CANDIDATE_STAGES.map((stage) => ({ stage, label: stageLabel(stage), count: stageCounts[stage] })),
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Stages" className="flex flex-wrap items-center gap-2">
        {tabs.map(({ stage, label, count }) => (
          <Link
            key={label}
            href={candidateListHref({ ...filters, stage, page: 1 })}
            scroll={false}
            aria-current={filters.stage === stage ? "true" : undefined}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              filters.stage === stage
                ? "bg-primary-600 text-white"
                : "border border-gray-3 text-dark-5 hover:bg-gray-2 dark:border-dark-3 dark:text-dark-6"
            }`}
          >
            {label} ({count})
          </Link>
        ))}
      </nav>
      <form key={candidateListHref({ ...filters, page: 1 })} method="get" className="flex items-center gap-2">
        {filters.jobId && <input type="hidden" name="jobId" value={filters.jobId} />}
        {filters.stage && <input type="hidden" name="stage" value={filters.stage} />}
        <input
          name="search"
          type="search"
          aria-label="Search candidates"
          placeholder="Name or email"
          maxLength={100}
          defaultValue={filters.search}
          className="input-field w-full sm:w-56"
        />
        <button type="submit" className="btn-secondary">Search</button>
      </form>
    </div>
  );
}
