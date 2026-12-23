"use client";

import { useEffect, useState } from "react";
import { findLetterPeople, type LetterPerson } from "@/lib/actions/documents";

const TYPING_PAUSE_MS = 250;

export type ChosenPerson = { id: string; name: string };

type Matches = { total: number; items: LetterPerson[] };

interface Props {
  inputId: string;
  label: string;
  selected: ChosenPerson | null;
  onSelect: (person: ChosenPerson | null) => void;
  emptyText: string;
  required?: boolean;
}

function useMatches(search: string) {
  const [matches, setMatches] = useState<Matches | null>(null);
  const [failed, setFailed] = useState(false);
  const query = search.trim();

  useEffect(() => {
    if (!query) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const found = await findLetterPeople(query);
        if (current) { setMatches(found); setFailed(false); }
      } catch {
        if (current) setFailed(true);
      }
    }, TYPING_PAUSE_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [query]);

  return { matches: query ? matches : null, failed: query ? failed : false };
}

function statusText(failed: boolean, matches: Matches | null) {
  if (failed) return "Could not load people. Try searching again.";
  if (!matches) return "";
  if (matches.items.length === 0) return "Nobody matches this search.";
  if (matches.total > matches.items.length) return `Showing ${matches.items.length} of ${matches.total}. Type more to narrow the list.`;
  return "";
}

/** A collapsed search: matches appear only while typing, and the choice shows as a chip. Includes people who have left. */
export function PersonSearch({ inputId, label, selected, onSelect, emptyText, required }: Readonly<Props>) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const { matches, failed } = useMatches(search);
  const items = matches?.items ?? [];
  const listId = `${inputId}-list`;
  const showList = open && items.length > 0;

  function choose(person: LetterPerson) {
    onSelect({ id: person.id, name: person.name });
    setSearch("");
    setOpen(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") { setOpen(false); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (items.length) setActive((i) => (i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
      return;
    }
    if (e.key === "Enter") {
      // Enter would otherwise submit the surrounding form.
      e.preventDefault();
      if (showList && items[active]) choose(items[active]);
    }
  }

  return (
    <div>
      <label htmlFor={inputId} className="label-field">
        {label} {!required && <span className="text-muted font-normal">(optional)</span>}
      </label>
      <div className="mb-2 min-h-7 text-sm text-dark dark:text-white">
        {selected ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary-50 py-1 pl-3 pr-1 text-primary-700 dark:bg-primary-900/20 dark:text-primary-300">
            {selected.name}
            <button
              type="button"
              onClick={() => onSelect(null)}
              aria-label={`Clear ${selected.name}`}
              className="rounded-full px-1.5 leading-none hover:bg-primary-100 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:hover:bg-primary-900/40"
            >
              ×
            </button>
          </span>
        ) : (
          <span className="text-dark-5 dark:text-dark-6">{emptyText}</span>
        )}
      </div>
      <div className="relative">
        <input
          id={inputId}
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList ? `${listId}-${active}` : undefined}
          autoComplete="off"
          maxLength={100}
          value={search}
          onChange={(e) => { setSearch(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={handleKeyDown}
          placeholder={selected ? "Search to change" : "Type a name, code or email"}
          className="input-field"
        />
        {showList && (
          <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-gray-3 bg-white shadow-lg dark:border-dark-3 dark:bg-gray-dark">
            {items.map((person, i) => (
              <li
                key={person.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // mousedown, not click: a click fires after the input's blur has already closed the list.
                onMouseDown={(e) => { e.preventDefault(); choose(person); }}
                onMouseEnter={() => setActive(i)}
                className="cursor-pointer px-3 py-2 text-sm text-dark aria-selected:bg-primary-50 dark:text-white dark:aria-selected:bg-primary-900/20"
              >
                {person.name} <span className="text-muted">· {person.code} · {person.title}{person.isActive ? "" : " (left)"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p role="status" className="mt-1 text-xs text-dark-5 dark:text-dark-6">{open ? statusText(failed, matches) : ""}</p>
    </div>
  );
}
