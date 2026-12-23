"use client";

import { useEffect, useState } from "react";
import { findEmployees, type EmployeeMatches } from "@/lib/actions/employees";

const TYPING_PAUSE_MS = 250;

export type Colleague = { id: string; name: string; title: string };

interface Props {
  selected: Colleague | null;
  onSelect: (colleague: Colleague | null) => void;
  excludeId: string;
}

/** Searches active colleagues on the server; a company can have far more people than a drop-down can hold. */
export function ColleaguePicker({ selected, onSelect, excludeId }: Readonly<Props>) {
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<EmployeeMatches | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (selected) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const found = await findEmployees(search);
        if (current) { setMatches(found); setFailed(false); }
      } catch {
        if (current) setFailed(true);
      }
    }, search ? TYPING_PAUSE_MS : 0);
    return () => { current = false; clearTimeout(timer); };
  }, [search, selected]);

  if (selected) {
    return (
      <div>
        <p className="label-field">Colleague</p>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-gray-3 px-3 py-2 text-sm dark:border-dark-3">
          <span className="text-dark dark:text-white">{selected.name} <span className="text-muted">· {selected.title}</span></span>
          <button type="button" onClick={() => onSelect(null)} className="text-xs text-primary-600 hover:underline">Change</button>
        </div>
      </div>
    );
  }

  const shown = matches?.items.filter((p) => p.id !== excludeId) ?? [];
  const hidden = matches ? matches.total - matches.items.length : 0;

  return (
    <div>
      <label htmlFor="kudos-to" className="label-field">Colleague</label>
      <input
        id="kudos-to"
        type="search"
        maxLength={100}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
        placeholder="Search by name, title or email"
        className="input-field w-full"
      />
      {failed && <p className="mt-1 text-xs text-rose-600">Couldn&apos;t search colleagues. Please try again.</p>}
      {shown.length > 0 && (
        <ul className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-gray-3 dark:border-dark-3">
          {shown.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onSelect({ id: p.id, name: p.name, title: p.title })}
                className="w-full px-3 py-2 text-left text-sm hover:bg-gray-2 dark:hover:bg-dark-3"
              >
                <span className="text-dark dark:text-white">{p.name}</span>
                <span className="text-muted"> · {[p.title, p.department].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {matches && shown.length === 0 && !failed && <p className="mt-1 text-xs text-muted">No colleagues match &ldquo;{search}&rdquo;.</p>}
      {hidden > 0 && <p className="mt-1 text-xs text-muted">{hidden} more match. Type more of the name to narrow the list.</p>}
    </div>
  );
}
