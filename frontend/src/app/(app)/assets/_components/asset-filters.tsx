"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AssetFilters } from "@/lib/actions/assets";
import { CATEGORIES, CATEGORY_LABEL, STATUSES, STATUS_LABEL, asCategory, asStatus, assetsListHref } from "./asset-options";

/** Filters live in the URL, and any change starts again at page 1. Without JavaScript it is a plain GET form. */
export function AssetFiltersForm({ filters }: Readonly<{ filters: AssetFilters }>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function apply(form: HTMLFormElement) {
    const data = new FormData(form);
    const href = assetsListHref({
      search: String(data.get("search") ?? "").trim() || undefined,
      category: asCategory(data.get("category")),
      status: asStatus(data.get("status")),
      heldByFormer: data.get("heldByFormer") === "true",
    });
    startTransition(() => router.push(href, { scroll: false }));
  }

  return (
    <form
      key={assetsListHref({ ...filters, page: 1 })}
      action="/assets"
      method="get"
      role="search"
      aria-busy={isPending}
      onSubmit={(e) => { e.preventDefault(); apply(e.currentTarget); }}
      className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-7"
    >
      <input
        type="search" name="search" maxLength={100} defaultValue={filters.search}
        aria-label="Search assets" placeholder="Tag, name, serial or holder" className="input-field h-9 sm:col-span-2"
      />
      <select name="category" aria-label="Category" defaultValue={filters.category ?? ""} onChange={(e) => apply(e.currentTarget.form!)} className="input-field h-9">
        <option value="">All categories</option>
        {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
      </select>
      <select name="status" aria-label="Status" defaultValue={filters.status ?? ""} onChange={(e) => apply(e.currentTarget.form!)} className="input-field h-9">
        <option value="">All statuses</option>
        {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
      </select>
      <label className="flex h-9 items-center gap-1.5 whitespace-nowrap text-sm text-dark lg:col-span-2 dark:text-white">
        <input type="checkbox" name="heldByFormer" value="true" defaultChecked={filters.heldByFormer} onChange={(e) => apply(e.currentTarget.form!)} />
        Held by former employees
      </label>
      <button type="submit" disabled={isPending} className="btn-primary h-9 disabled:opacity-60">{isPending ? "Searching…" : "Search"}</button>
    </form>
  );
}
