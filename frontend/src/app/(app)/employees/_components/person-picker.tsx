"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { findEmployees, type EmployeeMatches } from "@/lib/actions/employees";
import type { UserRole } from "@/types/domain";

const TYPING_PAUSE_MS = 250;

/** role is known only when picked from the search, and only HR sees it. */
export type PickedPerson = { id: string; name: string; role?: UserRole | null };

interface Props {
  inputId: string;
  label: string;
  selected: PickedPerson | null;
  onSelect: (person: PickedPerson | null) => void;
  /** Shown when nobody is selected, e.g. "No head assigned". */
  emptyText: string;
  removeText: string;
  /** Someone who can't be picked, such as the person being edited. */
  excludeId?: string;
  /** Warn when the chosen person can't approve anything, for a manager picker. */
  needsApprover?: boolean;
}

/** Searches active colleagues on the server, because a company can have far more people than a drop-down can hold. */
export function PersonPicker({ inputId, label, selected, onSelect, emptyText, removeText, excludeId, needsApprover }: Readonly<Props>) {
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<EmployeeMatches | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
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
  }, [search]);

  const shown = matches?.items.filter((person) => person.id !== excludeId) ?? [];

  return (
    <div>
      <label htmlFor={inputId} className="label-field">
        {label} <span className="text-muted font-normal">(optional)</span>
      </label>
      <div className="mb-2 flex items-center justify-between gap-2 text-sm text-dark dark:text-white">
        <span>{selected ? selected.name : emptyText}</span>
        {selected && (
          <button type="button" onClick={() => onSelect(null)} className="text-xs text-rose-600 hover:underline">{removeText}</button>
        )}
      </div>
      {needsApprover && selected?.role === "EMPLOYEE" && (
        <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
          {selected.name} has the Employee role, so they can&apos;t approve leave or claims. Change their role to Manager in{" "}
          <Link href="/admin/users" className="font-medium underline">Users &amp; Roles</Link>.
        </p>
      )}
      <input
        id={inputId}
        type="search"
        maxLength={100}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        // Enter would submit the surrounding form.
        onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
        placeholder="Search by name, title or email"
        className="input-field"
      />
      {shown.length > 0 && (
        <ul className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-gray-3 dark:border-dark-3">
          {shown.map((person) => (
            <li key={person.id}>
              <button
                type="button"
                aria-pressed={selected?.id === person.id}
                onClick={() => onSelect({ id: person.id, name: person.name, role: person.role })}
                className="w-full px-3 py-2 text-left text-sm text-dark hover:bg-gray-2 aria-pressed:bg-primary-50 dark:text-white dark:hover:bg-dark-3 dark:aria-pressed:bg-primary-900/20"
              >
                {person.name} <span className="text-muted">· {person.title}{person.department ? ` (${person.department})` : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="mt-1 text-xs text-dark-5 dark:text-dark-6">
        {failed && "Could not load people. Try searching again."}
        {!failed && matches && shown.length === 0 && "Nobody matches this search."}
        {!failed && matches && matches.total > matches.items.length && `Showing ${matches.items.length} of ${matches.total}. Type to narrow the list.`}
      </p>
    </div>
  );
}
