"use client";

import { useEffect, useState } from "react";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Avatar } from "@/components/ui/avatar";
import { getAcknowledgements, type Acknowledgements, type Announcement } from "@/lib/actions/announcements";
import { lastPageOf } from "@/lib/paging";

interface Props {
  announcement: Announcement;
  onClose: () => void;
}

export function AcksDialog({ announcement, onClose }: Readonly<Props>) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Acknowledgements | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    getAcknowledgements(announcement.id, page)
      .then((loaded) => { if (current) { setData(loaded); setFailed(false); } })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [announcement.id, page]);

  const percent = data && data.audience ? Math.round((data.acknowledged / data.audience) * 100) : 0;
  const last = data ? lastPageOf(data.pending) : 1;

  return (
    <ModalDialog title="Confirmations" description={announcement.title} onClose={onClose}>
      {failed && <p className="text-sm text-rose-600">Couldn&apos;t load confirmations. Please try again.</p>}
      {!data && !failed && <p className="text-muted">Loading…</p>}
      {data && (
        <div className="space-y-4">
          <div>
            <p className="text-sm text-dark dark:text-white">
              <span className="text-2xl font-bold">{data.acknowledged}</span> of {data.audience} people confirmed ({percent}%)
            </p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-2 dark:bg-dark-3" aria-hidden="true">
              <div className="h-full bg-emerald-500" style={{ width: `${percent}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted">Counts only active people in the audience today.</p>
          </div>

          <div>
            <h3 className="section-title">Not confirmed yet ({data.pending.total})</h3>
            {data.pending.items.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Everyone in the audience has confirmed.</p>
            ) : (
              <ul className="mt-2 max-h-72 divide-y divide-gray-3 overflow-y-auto dark:divide-dark-3">
                {data.pending.items.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-2">
                    <Avatar src={p.avatarUrl} name={p.name} size={32} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-dark dark:text-white">{p.name}</p>
                      <p className="truncate text-xs text-muted">{[p.title, p.department].filter(Boolean).join(" · ")}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {last > 1 && (
              <div className="mt-3 flex items-center justify-between">
                <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
                <span className="text-muted">Page {page} of {last}</span>
                <button type="button" className="btn-secondary" disabled={page >= last} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            )}
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
