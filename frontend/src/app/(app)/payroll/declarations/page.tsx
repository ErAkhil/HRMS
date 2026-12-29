import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { orElse } from "@/lib/or-else";
import { companyToday } from "@/lib/company-today";
import { lastPageOf, pageParam } from "@/lib/paging";
import { getDeclarations } from "@/lib/actions/tax-admin";
import { asDeclarationStatus, fyOfDay, fyParam, type DeclarationFilters, type DeclarationsPage } from "@/lib/actions/tax-types";
import { PayrollHrNav } from "../_components/payroll-hr-nav";
import { DeclarationsClient } from "./_components/declarations-client";
import { declarationsHref } from "./_components/declarations-href";

export const metadata = { title: "Tax declarations" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

export default async function DeclarationsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const [sp, today] = await Promise.all([searchParams, companyToday()]);
  const currentFy = fyOfDay(today.year, today.month);
  const filters: DeclarationFilters = {
    fy: fyParam(sp.fy, currentFy),
    page: pageParam(sp.page),
    status: asDeclarationStatus(one(sp.status)),
    search: one(sp.search).slice(0, 100) || undefined,
  };

  const loaded = await getDeclarations(filters).catch(orElse(null));
  const empty: DeclarationsPage = { items: [], total: 0, page: 1, pageSize: 25, counts: { SUBMITTED: 0, APPROVED: 0, REJECTED: 0 } };
  const data = loaded ?? empty;
  const lastPage = lastPageOf(data);
  if (data.page > lastPage) redirect(declarationsHref({ ...filters, page: lastPage }));

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Tax declarations</h1>
          <p className="text-muted">Savings people declared for the old regime. Only approved amounts lower their tax.</p>
        </div>
      </div>
      <PayrollHrNav current="/payroll/declarations" />
      <DeclarationsClient
        data={data}
        filters={filters}
        currentFy={currentFy}
        ownEmployeeId={user.employeeId ?? null}
        loadFailed={!loaded}
      />
    </div>
  );
}
