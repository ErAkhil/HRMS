import Link from "next/link";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { orElse } from "@/lib/or-else";
import { companyToday } from "@/lib/company-today";
import { getEmployeeForm16 } from "@/lib/actions/tax-admin";
import { fyLabel, fyOfDay, fyParam } from "@/lib/actions/tax-types";
import { Form16View } from "@/app/(app)/tax/_components/form16-view";

export const metadata = { title: "Form 16" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function EmployeeForm16Page({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const [sp, today] = await Promise.all([searchParams, companyToday()]);
  const employeeId = typeof sp.employee === "string" ? sp.employee.slice(0, 64) : "";
  if (!employeeId) redirect("/payroll/tax-people");
  const fy = fyParam(sp.fy, fyOfDay(today.year, today.month));
  const form = await getEmployeeForm16(employeeId, fy).catch(orElse(null));

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href={`/payroll/tax-people?fy=${fy}`} className="hover:text-primary-600">Tax by person</Link>
            <span>/</span>
            <span>Form 16</span>
          </div>
          <h1 className="page-title">{form ? form.employee.name : "Form 16"} · {fyLabel(fy)}</h1>
        </div>
      </div>
      {form ? (
        <Form16View form={form} />
      ) : (
        <div className="card card-p text-sm text-dark-5 dark:text-dark-6">Couldn&apos;t load this statement. Please try again.</div>
      )}
    </div>
  );
}
