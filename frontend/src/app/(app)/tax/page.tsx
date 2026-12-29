import { requireAuth } from "@/lib/session";
import { orElse } from "@/lib/or-else";
import { companyToday } from "@/lib/company-today";
import { getMyTax } from "@/lib/actions/tax";
import { fyOfDay, fyParam } from "@/lib/actions/tax-types";
import { TaxClient } from "./_components/tax-client";

export const metadata = { title: "My tax" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function MyTaxPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const user = await requireAuth();
  const [sp, today] = await Promise.all([searchParams, companyToday()]);
  const currentFy = fyOfDay(today.year, today.month);
  const fy = fyParam(sp.fy, currentFy);
  const tax = user.employeeId ? await getMyTax(fy).catch(orElse(null)) : null;

  return <TaxClient tax={tax} fy={fy} currentFy={currentFy} hasProfile={!!user.employeeId} />;
}
