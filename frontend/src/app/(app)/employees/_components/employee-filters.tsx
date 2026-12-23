"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Department, EmployeeFilters } from "@/lib/actions/employees";
import { employeeListHref } from "./employee-list-href";

const FIELD = "h-9 rounded-lg border border-gray-3 bg-gray-2 px-3 text-sm outline-none focus:border-primary-600 dark:border-dark-3 dark:bg-dark-3 dark:text-white dark:placeholder-dark-6";

interface Props {
  filters: EmployeeFilters;
  departments: Department[];
}

/** Filters live in the URL, and any change starts again at page 1. Without JavaScript it is a plain GET form. */
export function EmployeeFiltersForm({ filters, departments }: Readonly<Props>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function apply(form: HTMLFormElement) {
    const data = new FormData(form);
    const href = employeeListHref({
      search: String(data.get("search") ?? "").trim() || undefined,
      departmentId: String(data.get("dept") ?? "") || undefined,
      sort: data.get("sort") === "newest" ? "newest" : undefined,
    });
    startTransition(() => router.push(href, { scroll: false }));
  }

  return (
    <form
      key={employeeListHref({ ...filters, page: 1 })}
      action="/employees"
      method="get"
      role="search"
      aria-busy={isPending}
      onSubmit={(e) => { e.preventDefault(); apply(e.currentTarget); }}
      className="flex min-w-48 flex-1 flex-wrap items-center gap-3"
    >
      <input
        type="search" name="search" maxLength={100} defaultValue={filters.search}
        aria-label="Search employees" placeholder="Search by name, title or email" className={`min-w-48 flex-1 ${FIELD}`}
      />
      <select name="dept" aria-label="Department" defaultValue={filters.departmentId ?? ""} onChange={(e) => apply(e.currentTarget.form!)} className={FIELD}>
        <option value="">All Departments</option>
        {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
      <select name="sort" aria-label="Sort by" defaultValue={filters.sort ?? "name"} onChange={(e) => apply(e.currentTarget.form!)} className={FIELD}>
        <option value="name">Name A–Z</option>
        <option value="newest">Newest joiners</option>
      </select>
      <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">{isPending ? "Searching…" : "Search"}</button>
    </form>
  );
}
