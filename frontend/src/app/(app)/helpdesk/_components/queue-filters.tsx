"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Assignee, TicketFilters } from "@/lib/actions/helpdesk";
import {
  CATEGORIES, CATEGORY_LABEL, PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL,
  asCategory, asPriority, asStatus, helpdeskHref,
} from "./ticket-options";

/** Filters live in the URL, and any change starts again at page 1. Without JavaScript it is a plain GET form. */
export function QueueFilters({ filters, assignees }: Readonly<{ filters: TicketFilters; assignees: Assignee[] }>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function apply(form: HTMLFormElement) {
    const data = new FormData(form);
    const href = helpdeskHref({
      view: "queue",
      search: String(data.get("search") ?? "").trim() || undefined,
      status: asStatus(data.get("status")),
      category: asCategory(data.get("category")),
      priority: asPriority(data.get("priority")),
      assignee: String(data.get("assignee") ?? "") || undefined,
    });
    startTransition(() => router.push(href, { scroll: false }));
  }

  const change = (e: React.ChangeEvent<HTMLSelectElement>) => apply(e.currentTarget.form!);

  return (
    <form
      key={helpdeskHref({ ...filters, view: "queue", page: 1 })}
      action="/helpdesk" method="get" role="search" aria-busy={isPending}
      onSubmit={(e) => { e.preventDefault(); apply(e.currentTarget); }}
      className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7"
    >
      <input type="hidden" name="view" value="queue" />
      <input type="search" name="search" maxLength={100} defaultValue={filters.search} aria-label="Search tickets" placeholder="#number, subject or name" className="input-field h-9 sm:col-span-2" />
      <select name="status" aria-label="Status" defaultValue={filters.status ?? ""} onChange={change} className="input-field h-9">
        <option value="">All statuses</option>
        {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
      </select>
      <select name="category" aria-label="Category" defaultValue={filters.category ?? ""} onChange={change} className="input-field h-9">
        <option value="">All categories</option>
        {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
      </select>
      <select name="priority" aria-label="Priority" defaultValue={filters.priority ?? ""} onChange={change} className="input-field h-9">
        <option value="">All priorities</option>
        {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
      </select>
      <select name="assignee" aria-label="Assignee" defaultValue={filters.assignee ?? ""} onChange={change} className="input-field h-9">
        <option value="">Anyone</option>
        <option value="me">Assigned to me</option>
        <option value="none">Unassigned</option>
        {assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <button type="submit" disabled={isPending} className="btn-primary h-9 disabled:opacity-60">{isPending ? "Searching…" : "Search"}</button>
    </form>
  );
}
