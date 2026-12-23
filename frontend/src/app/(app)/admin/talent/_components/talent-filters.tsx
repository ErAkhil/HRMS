"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { TalentArea, TalentFilters } from "@/lib/actions/careers";
import { AREA_OPTIONS } from "@/app/(marketing)/careers/_data/talent-areas";
import { talentHref } from "./talent-href";

const FIELD = "h-9 rounded-lg border border-gray-3 bg-gray-2 px-3 text-sm outline-none focus:border-primary-600 dark:border-dark-3 dark:bg-dark-3 dark:text-white dark:placeholder-dark-6";

/** Filters live in the URL, and any change starts again at page 1. Without JavaScript it is a plain GET form. */
export function TalentFiltersForm({ filters }: Readonly<{ filters: TalentFilters }>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function apply(form: HTMLFormElement) {
    const data = new FormData(form);
    const href = talentHref({
      status: filters.status,
      area: (String(data.get("area") ?? "") || undefined) as TalentArea | undefined,
      search: String(data.get("search") ?? "").trim() || undefined,
    });
    startTransition(() => router.push(href, { scroll: false }));
  }

  return (
    <form
      key={talentHref({ ...filters, page: 1 })}
      action="/admin/talent"
      method="get"
      role="search"
      aria-busy={isPending}
      onSubmit={(e) => { e.preventDefault(); apply(e.currentTarget); }}
      className="flex flex-wrap items-center gap-3"
    >
      {filters.status && <input type="hidden" name="status" value={filters.status} />}
      <input
        type="search" name="search" maxLength={100} defaultValue={filters.search}
        aria-label="Search introductions" placeholder="Search by name or email" className={`min-w-48 flex-1 ${FIELD}`}
      />
      <select name="area" aria-label="Area" defaultValue={filters.area ?? ""} onChange={(e) => apply(e.currentTarget.form!)} className={FIELD}>
        <option value="">All areas</option>
        {AREA_OPTIONS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
      </select>
      <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">{isPending ? "Searching…" : "Search"}</button>
    </form>
  );
}
