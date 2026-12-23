import { redirect } from "next/navigation";
import { getOrganizations } from "@/lib/actions/organizations";
import { requireRole } from "@/lib/session";
import { OrganizationsClient } from "./_components/organizations-client";
import { orgListHref } from "./_components/org-list-href";
import { PLAN_OPTIONS } from "./_components/plan-labels";

export const metadata = { title: "Organizations" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

export default async function OrganizationsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const user = await requireRole("SUPER_ADMIN");
  const sp = await searchParams;
  const page = Number(one(sp.page));
  const filters = {
    page: Number.isInteger(page) && page > 0 ? Math.min(page, 1_000_000) : 1,
    search: one(sp.search).slice(0, 100) || undefined,
    plan: PLAN_OPTIONS.find((p) => p === sp.plan),
    needsAdmin: sp.needsAdmin === "true",
  };
  const data = await getOrganizations(filters);

  // Deleting the last company on the last page would otherwise leave an empty table.
  const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
  if (filters.page > lastPage) redirect(orgListHref({ ...filters, page: lastPage }));

  return <OrganizationsClient data={data} filters={filters} ownOrgId={user.orgId} />;
}
