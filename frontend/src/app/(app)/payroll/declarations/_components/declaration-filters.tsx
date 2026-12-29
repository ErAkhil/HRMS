"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { asDeclarationStatus, fyLabel, fyOptions, type DeclarationFilters } from "@/lib/actions/tax-types";
import { declarationsHref } from "./declarations-href";

/** Filters live in the URL, and any change starts again at page 1. Without JavaScript it is a plain GET form. */
export function DeclarationFiltersForm({ filters, currentFy }: Readonly<{ filters: DeclarationFilters; currentFy: number }>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function apply(form: HTMLFormElement) {
    const data = new FormData(form);
    const href = declarationsHref({
      fy: Number(data.get("fy")) || currentFy,
      status: asDeclarationStatus(data.get("status")),
      search: String(data.get("search") ?? "").trim() || undefined,
    });
    startTransition(() => router.push(href, { scroll: false }));
  }

  return (
    <form
      key={declarationsHref({ ...filters, page: 1 })}
      action="/payroll/declarations"
      method="get"
      role="search"
      aria-busy={isPending}
      onSubmit={(e) => { e.preventDefault(); apply(e.currentTarget); }}
      className="flex flex-wrap items-center gap-2"
    >
      <input type="search" name="search" maxLength={100} defaultValue={filters.search}
        aria-label="Search people" placeholder="Search by name or code" className="input-field h-9 min-w-48" />
      <select name="fy" aria-label="Financial year" defaultValue={filters.fy} onChange={(e) => apply(e.currentTarget.form!)} className="input-field h-9">
        {fyOptions(currentFy).map((fy) => <option key={fy} value={fy}>{fyLabel(fy)}</option>)}
      </select>
      <select name="status" aria-label="Status" defaultValue={filters.status ?? ""} onChange={(e) => apply(e.currentTarget.form!)} className="input-field h-9">
        <option value="">All statuses</option>
        <option value="SUBMITTED">Waiting for review</option>
        <option value="APPROVED">Approved</option>
        <option value="REJECTED">Rejected</option>
      </select>
      <button type="submit" disabled={isPending} className="btn-primary h-9 disabled:opacity-60">{isPending ? "Searching…" : "Search"}</button>
    </form>
  );
}
