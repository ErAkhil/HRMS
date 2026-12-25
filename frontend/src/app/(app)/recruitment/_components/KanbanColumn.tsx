"use client";

import { useState, useTransition } from "react";
import { Avatar } from "@/components/ui/avatar";
import { loadMoreCandidates, type CandidateStage, type SerializedCandidate } from "@/lib/actions/recruitment";
import { runAction, LOAD_FAILED } from "@/lib/run-action";

interface KanbanColumnProps {
  stage: CandidateStage;
  title: string;
  headerColor: string;
  dotColor: string;
  /** The first page of the column. */
  candidates: SerializedCandidate[];
  total: number;
  pageSize: number;
}

export function KanbanColumn({ stage, title, headerColor, dotColor, candidates, total, pageSize }: Readonly<KanbanColumnProps>) {
  const [more, setMore] = useState<SerializedCandidate[]>([]);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  // Someone applying while the board is open moves the pages along, so a card can arrive twice.
  const cards = [...new Map([...candidates, ...more].map((c) => [c.id, c])).values()];
  const hasMore = page * pageSize < total;

  function loadMore() {
    startTransition(async () => {
      const result = await runAction(() => loadMoreCandidates(stage, page + 1, pageSize), LOAD_FAILED);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError("");
      setMore((prev) => [...prev, ...result.data.items]);
      setPage(page + 1);
    });
  }

  return (
    <section aria-label={title} className="flex flex-col min-w-[260px] flex-1">
      <div className={`flex items-center justify-between rounded-t-xl px-4 py-3 ${headerColor}`}>
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${dotColor}`} />
          <span className="text-sm font-semibold text-dark dark:text-white">{title}</span>
        </div>
        <span className="rounded-full bg-white/30 px-2.5 py-0.5 text-xs font-semibold text-dark dark:text-white dark:bg-black/20">
          {total}
        </span>
      </div>

      <div className="rounded-b-xl bg-gray-1 dark:bg-dark-3/50 p-2 space-y-2 flex-1">
        {cards.map((candidate) => (
          <div
            key={candidate.id}
            className="rounded-xl bg-white p-3.5 shadow-card dark:bg-dark-2 dark:border dark:border-dark-3 cursor-pointer hover:shadow-md transition-shadow"
          >
            <div className="flex items-center gap-2.5">
              <Avatar src={null} name={candidate.name} size={34} className="shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-dark dark:text-white leading-tight">{candidate.name}</p>
                <p className="text-xs text-dark-5 dark:text-dark-6 truncate">{candidate.email}</p>
              </div>
            </div>

            <p className="mt-2 text-xs text-dark-5 dark:text-dark-6">
              <span className="font-medium text-dark dark:text-white/80">Applying for:</span> {candidate.jobTitle}
            </p>

            <p className="mt-2.5 text-xs text-dark-5 dark:text-dark-6">
              Applied {new Date(candidate.appliedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}
            </p>
          </div>
        ))}

        {cards.length === 0 && (
          <p className="py-4 text-center text-xs text-dark-5 dark:text-dark-6">No candidates</p>
        )}
        {error && <p role="alert" className="px-2 text-xs text-rose-600 dark:text-rose">{error}</p>}
        {hasMore && (
          <button type="button" onClick={loadMore} disabled={isPending} className="btn-secondary w-full justify-center disabled:opacity-60">
            {isPending ? "Loading…" : "Load more"}
          </button>
        )}
      </div>
    </section>
  );
}
