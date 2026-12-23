"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ClaimFilters } from "@/lib/actions/reimbursements";
import { CLAIM_CATEGORIES, CLAIM_STATUSES, asCategory, asStatus } from "./claim-options";
import { claimsListHref } from "./claims-list-href";

/** Filters live in the URL, and any change starts again at page 1. Without JavaScript it is a plain GET form. */
export function ClaimFiltersForm({ filters }: Readonly<{ filters: ClaimFilters }>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function apply(form: HTMLFormElement) {
    const data = new FormData(form);
    const href = claimsListHref({
      search: String(data.get("search") ?? "").trim() || undefined,
      category: asCategory(data.get("category")),
      status: asStatus(data.get("status")),
    });
    startTransition(() => router.push(href, { scroll: false }));
  }

  return (
    <form
      key={claimsListHref({ ...filters, page: 1 })}
      action="/payroll/reimbursements"
      method="get"
      role="search"
      aria-busy={isPending}
      onSubmit={(e) => { e.preventDefault(); apply(e.currentTarget); }}
      className="flex flex-wrap items-center gap-2"
    >
      <input
        type="search" name="search" maxLength={100} defaultValue={filters.search}
        aria-label="Search claims" placeholder="Search by name or description" className="input-field h-9 min-w-48"
      />
      <select name="category" aria-label="Category" defaultValue={filters.category ?? ""} onChange={(e) => apply(e.currentTarget.form!)} className="input-field h-9">
        <option value="">All Categories</option>
        {CLAIM_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>
      <select name="status" aria-label="Status" defaultValue={filters.status ?? ""} onChange={(e) => apply(e.currentTarget.form!)} className="input-field h-9">
        <option value="">All Status</option>
        {CLAIM_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </select>
      <button type="submit" disabled={isPending} className="btn-primary h-9 disabled:opacity-60">{isPending ? "Searching…" : "Search"}</button>
    </form>
  );
}
