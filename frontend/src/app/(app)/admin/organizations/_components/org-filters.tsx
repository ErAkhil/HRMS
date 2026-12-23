import Link from "next/link";
import type { OrgFilters } from "@/lib/actions/organizations";
import { orgListHref } from "./org-list-href";
import { PLAN_LABELS, PLAN_OPTIONS } from "./plan-labels";

interface Props {
  filters: OrgFilters;
  needsAdminCount: number;
}

// A plain GET form: filters live in the URL, and a new search starts again at page 1.
export function OrgFiltersForm({ filters, needsAdminCount }: Readonly<Props>) {
  return (
    <form key={orgListHref({ ...filters, page: 1 })} method="get" className="card-p flex flex-wrap items-end gap-3">
      <div className="w-full sm:w-64">
        <label htmlFor="org-search" className="label-field">Search</label>
        <input id="org-search" name="search" type="search" maxLength={100} defaultValue={filters.search} placeholder="Company name or slug" className="input-field" />
      </div>
      <div>
        <label htmlFor="org-plan" className="label-field">Plan</label>
        <select id="org-plan" name="plan" defaultValue={filters.plan ?? ""} className="input-field">
          <option value="">All plans</option>
          {PLAN_OPTIONS.map((p) => <option key={p} value={p}>{PLAN_LABELS[p]}</option>)}
        </select>
      </div>
      <label className="flex items-center gap-2 py-2 text-sm text-dark dark:text-white">
        <input type="checkbox" name="needsAdmin" value="true" defaultChecked={filters.needsAdmin} className="size-4 rounded accent-primary-600" />
        Needs admin ({needsAdminCount})
      </label>
      <button type="submit" className="btn-primary">Filter</button>
      <Link href="/admin/organizations" className="btn-secondary">Reset</Link>
    </form>
  );
}
