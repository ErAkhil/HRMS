import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getClaims, type Claim, type ClaimFilters, type ClaimsPage } from "@/lib/actions/reimbursements";
import { lastPageOf, pageParam } from "@/lib/paging";
import { orElse } from "@/lib/or-else";
import { companyToday } from "@/lib/company-today";
import { ReimbursementsClient } from "./_components/reimbursements-client";
import { claimsListHref } from "./_components/claims-list-href";
import { asCategory, asStatus } from "./_components/claim-options";
import type { ClaimRow } from "./_components/claims-table";

export const metadata = { title: "Reimbursements" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

const NONE = { count: 0, amount: 0 };
const NOTHING: ClaimsPage = { items: [], total: 0, page: 1, pageSize: 25, summary: { pending: NONE, approved: NONE, count: 0 } };

function toRow(c: Claim, ownId: string | null | undefined): ClaimRow {
  return {
    id: c.id,
    employeeName: `${c.employee.firstName} ${c.employee.lastName}`,
    category: c.category,
    amount: c.amount,
    date: c.date,
    description: c.description,
    status: c.status,
    isOwn: !!ownId && c.employeeId === ownId,
  };
}

export default async function ReimbursementsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const [session, sp] = await Promise.all([auth(), searchParams]);
  const role = session?.user?.role ?? "";
  const filters: ClaimFilters = {
    page: pageParam(sp.page),
    search: one(sp.search).slice(0, 100) || undefined,
    status: asStatus(one(sp.status)),
    category: asCategory(one(sp.category)),
  };

  const [loaded, today] = await Promise.all([getClaims(filters).catch(orElse(null)), companyToday()]);
  const data = loaded ?? NOTHING;
  const lastPage = lastPageOf(data);
  if (data.page > lastPage) redirect(claimsListHref({ ...filters, page: lastPage }));

  return (
    <ReimbursementsClient
      claims={data.items.map((c) => toRow(c, session?.user?.employeeId))}
      paging={{ page: data.page, pageSize: data.pageSize, total: data.total }}
      summary={data.summary}
      filters={filters}
      canDecide={["SUPER_ADMIN", "HR_ADMIN", "MANAGER"].includes(role)}
      loadFailed={!loaded}
      today={today.iso}
    />
  );
}
