import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { orElse } from "@/lib/or-else";
import { companyToday } from "@/lib/company-today";
import { lastPageOf, pageParam, type Page } from "@/lib/paging";
import { getTaxPeople } from "@/lib/actions/tax-admin";
import { fyOfDay, fyParam, type TaxPeopleFilters, type TaxPerson } from "@/lib/actions/tax-types";
import { PayrollHrNav } from "../_components/payroll-hr-nav";
import { TaxPeopleClient } from "./_components/tax-people-client";
import { taxPeopleHref } from "./_components/tax-people-href";

export const metadata = { title: "Tax by person" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

export default async function TaxPeoplePage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const [sp, today] = await Promise.all([searchParams, companyToday()]);
  const currentFy = fyOfDay(today.year, today.month);
  const filters: TaxPeopleFilters = {
    fy: fyParam(sp.fy, currentFy),
    page: pageParam(sp.page),
    search: one(sp.search).slice(0, 100) || undefined,
  };

  const loaded = await getTaxPeople(filters).catch(orElse(null));
  const data: Page<TaxPerson> = loaded ?? { items: [], total: 0, page: 1, pageSize: 25 };
  const lastPage = lastPageOf(data);
  if (data.page > lastPage) redirect(taxPeopleHref({ ...filters, page: lastPage }));

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Tax by person</h1>
          <p className="text-muted">Each person&apos;s regime, declared and approved savings, and pay from before they were paid here</p>
        </div>
      </div>
      <PayrollHrNav current="/payroll/tax-people" />
      <TaxPeopleClient data={data} filters={filters} currentFy={currentFy} ownEmployeeId={user.employeeId ?? null} loadFailed={!loaded} />
    </div>
  );
}
