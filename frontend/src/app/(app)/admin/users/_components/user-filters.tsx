"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { UserFilters, UserRole } from "@/lib/actions/admin";
import { userListHref } from "./user-list-href";

const ROLES: UserRole[] = ["SUPER_ADMIN", "HR_ADMIN", "MANAGER", "EMPLOYEE"];

const asRole = (value: FormDataEntryValue | null): UserRole | undefined =>
  ROLES.find((role) => role === value);

/** Filters live in the URL, and any change starts again at page 1. Without JavaScript it is a plain GET form. */
export function UserFiltersForm({ filters, canSeeSuperAdmin }: Readonly<{ filters: UserFilters; canSeeSuperAdmin: boolean }>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function apply(form: HTMLFormElement) {
    const data = new FormData(form);
    const href = userListHref({
      search: String(data.get("search") ?? "").trim() || undefined,
      role: asRole(data.get("role")),
    });
    startTransition(() => router.push(href, { scroll: false }));
  }

  return (
    <form
      key={userListHref({ ...filters, page: 1 })}
      action="/admin/users"
      method="get"
      role="search"
      aria-busy={isPending}
      onSubmit={(e) => { e.preventDefault(); apply(e.currentTarget); }}
      className="flex flex-wrap items-center gap-3"
    >
      <input
        type="search" name="search" maxLength={100} defaultValue={filters.search}
        aria-label="Search users" placeholder="Search by name or email..." className="input-field w-full sm:w-64"
      />
      <select name="role" aria-label="Filter by role" defaultValue={filters.role ?? ""} onChange={(e) => apply(e.currentTarget.form!)} className="input-field">
        <option value="">All Roles</option>
        {(canSeeSuperAdmin || filters.role === "SUPER_ADMIN") && <option value="SUPER_ADMIN">Super Admin</option>}
        <option value="HR_ADMIN">HR Admin</option>
        <option value="MANAGER">Manager</option>
        <option value="EMPLOYEE">Employee</option>
      </select>
      <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">{isPending ? "Searching…" : "Search"}</button>
    </form>
  );
}
