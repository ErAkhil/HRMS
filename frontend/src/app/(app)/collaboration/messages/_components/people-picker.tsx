"use client";

import { useEffect, useState } from "react";
import { getDmUsers, type DmUser } from "@/lib/actions/dm";

interface Props {
  title: string;
  excludeIds?: string[];
  disabled?: boolean;
  onSelect: (user: DmUser) => void;
  onClose: () => void;
}

export function PeoplePicker({ title, excludeIds = [], disabled = false, onSelect, onClose }: Readonly<Props>) {
  const [q, setQ] = useState("");
  const [users, setUsers] = useState<DmUser[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDmUsers()
      .then(setUsers)
      .catch(() => setUsers([]))
      .finally(() => setLoading(false));
  }, []);

  const filtered = users.filter((u) => !excludeIds.includes(u.userId) && (!q || u.name.toLowerCase().includes(q.toLowerCase())));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-modal dark:bg-dark-2">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-dark dark:text-white">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="text-dark-5 hover:text-dark dark:text-dark-6">
            <svg className="size-5" viewBox="0 0 24 24" fill="none"><path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        </div>
        <input
          placeholder="Search people..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
          className="mb-3 h-9 w-full rounded-lg border border-gray-3 bg-gray-2 px-3 text-sm outline-none focus:border-primary-600 dark:border-dark-3 dark:bg-dark-3 dark:text-white"
        />
        <div className="max-h-64 overflow-y-auto space-y-0.5">
          {loading && <p className="py-4 text-center text-sm text-dark-5">Loading...</p>}
          {!loading && filtered.length === 0 && <p className="py-4 text-center text-sm text-dark-5">No people found.</p>}
          {filtered.map((u) => (
            <button key={u.userId} disabled={disabled} onClick={() => onSelect(u)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-gray-2 disabled:opacity-50 dark:hover:bg-dark-3">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-violet-100 text-xs font-bold text-violet-700 dark:bg-violet-900/30 dark:text-violet-300">
                {u.name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)}
              </div>
              <div>
                <p className="text-sm font-semibold text-dark dark:text-white">{u.name}</p>
                {u.jobTitle && <p className="text-xs text-dark-5 dark:text-dark-6">{u.jobTitle}</p>}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
