"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LEAVE_TYPES, leaveTypeLabel } from "@/lib/leave-format";
import { approvalsHref, leaveTypeParam, type ApprovalFilters } from "./approvals-href";

const FIELD = "h-9 rounded-lg border border-gray-3 bg-gray-2 px-3 text-sm outline-none focus:border-primary-600 dark:border-dark-3 dark:bg-dark-3 dark:text-white dark:placeholder-dark-6";

/** Filters live in the URL, and any change starts again at page 1. Without JavaScript it is a plain GET form. */
export function ApprovalsFiltersForm({ filters }: Readonly<{ filters: ApprovalFilters }>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function apply(form: HTMLFormElement) {
    const data = new FormData(form);
    const href = approvalsHref({
      search: String(data.get("search") ?? "").trim() || undefined,
      leaveType: leaveTypeParam(String(data.get("type") ?? "")),
    });
    startTransition(() => router.push(href, { scroll: false }));
  }

  return (
    <form
      key={approvalsHref({ ...filters, page: 1 })}
      action="/leave/approvals"
      method="get"
      role="search"
      aria-busy={isPending}
      onSubmit={(e) => { e.preventDefault(); apply(e.currentTarget); }}
      className="card flex flex-wrap items-center gap-3 p-4"
    >
      <input
        type="search" name="search" maxLength={100} defaultValue={filters.search}
        aria-label="Search requests" placeholder="Search by name or reason" className={`min-w-48 flex-1 ${FIELD}`}
      />
      <select name="type" aria-label="Leave type" defaultValue={filters.leaveType ?? ""} onChange={(e) => apply(e.currentTarget.form!)} className={FIELD}>
        <option value="">All leave types</option>
        {LEAVE_TYPES.map((t) => <option key={t} value={t}>{leaveTypeLabel(t)}</option>)}
      </select>
      <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">{isPending ? "Searching…" : "Search"}</button>
    </form>
  );
}
