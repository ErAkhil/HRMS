"use client";

import { useEffect, useState } from "react";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { getSurveyResults, type HrSurvey, type SurveyResults } from "@/lib/actions/recognition";
import { lastPageOf } from "@/lib/paging";

interface Props {
  survey: HrSurvey;
  onClose: () => void;
}

function Stat({ label, value, hint }: Readonly<{ label: string; value: string; hint?: string }>) {
  return (
    <div className="rounded-lg border border-gray-3 p-3 dark:border-dark-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="text-xl font-bold text-dark dark:text-white">{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

function Distribution({ rows }: Readonly<{ rows: { score: number; count: number }[] }>) {
  const most = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="space-y-1">
      {rows.map((r) => (
        <li key={r.score} className="flex items-center gap-2 text-sm">
          <span className="w-6 text-right text-muted">{r.score}</span>
          <div className="h-3 flex-1 overflow-hidden rounded bg-gray-2 dark:bg-dark-3" aria-hidden="true">
            <div className="h-full bg-primary-600" style={{ width: `${(r.count / most) * 100}%` }} />
          </div>
          <span className="w-8 text-dark dark:text-white">{r.count}</span>
        </li>
      ))}
    </ul>
  );
}

export function SurveyResultsDialog({ survey, onClose }: Readonly<Props>) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SurveyResults | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    getSurveyResults(survey.id, page)
      .then((loaded) => { if (current) { setData(loaded); setFailed(false); } })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [survey.id, page]);

  return (
    <ModalDialog title={survey.title} description={survey.question} onClose={onClose}>
      {failed && <p className="text-sm text-rose-600">Couldn&apos;t load the results. Please try again.</p>}
      {!data && !failed && <p className="text-muted">Loading…</p>}
      {data && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Responses" value={String(data.responseCount)} />
            <Stat label="Participation" value={`${data.participationRate}%`} hint="of active employees" />
            {data.enough && data.enps !== null && <Stat label="eNPS" value={String(data.enps)} hint="% promoters − % detractors" />}
            {data.enough && data.enps === null && <Stat label="Average" value={data.average === null ? "–" : String(data.average)} hint="out of 5" />}
          </div>

          {data.shownCount < data.responseCount && (
            <p className="text-xs text-muted">
              {data.survey.open
                ? `Results include the first ${data.shownCount} answers and update every ${data.resultsStep}, so no single answer can be picked out.`
                : `Results include ${data.shownCount} of ${data.responseCount} answers: the last ${data.responseCount - data.shownCount} were too few to add without being picked out.`}
            </p>
          )}

          {!data.enough ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">{data.message}</p>
          ) : (
            <>
              {data.enps !== null && data.average !== null && <p className="text-sm text-muted">Average score {data.average} out of 10.</p>}
              <div>
                <h3 className="mb-2 text-sm font-semibold text-dark dark:text-white">Scores</h3>
                <Distribution rows={data.distribution} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-dark dark:text-white">Comments ({data.comments.total})</h3>
                <p className="text-xs text-muted">Shown in alphabetical order, so the order doesn&apos;t reveal when anyone answered.</p>
                {data.comments.items.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">Nobody left a comment.</p>
                ) : (
                  <ul className="mt-2 max-h-60 space-y-2 overflow-y-auto">
                    {data.comments.items.map((c, i) => (
                      <li key={`${page}-${i}`} className="whitespace-pre-line break-words rounded-lg bg-gray-1 px-3 py-2 text-sm text-dark dark:bg-dark-2 dark:text-white">{c}</li>
                    ))}
                  </ul>
                )}
                {lastPageOf(data.comments) > 1 && (
                  <div className="mt-3 flex items-center justify-between">
                    <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
                    <span className="text-muted">Page {page} of {lastPageOf(data.comments)}</span>
                    <button type="button" className="btn-secondary" disabled={page >= lastPageOf(data.comments)} onClick={() => setPage((p) => p + 1)}>Next</button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </ModalDialog>
  );
}
