import { requireRole } from "@/lib/session";
import { orElse } from "@/lib/or-else";
import { getOfficeLocations, getPayrollSettings } from "@/lib/actions/payroll-settings";
import { PayrollHrNav } from "../_components/payroll-hr-nav";
import { StatutorySettingsForm } from "./_components/statutory-settings-form";
import { OfficeTaxTable } from "./_components/office-tax-table";

export const metadata = { title: "Payroll settings" };

export default async function PayrollSettingsPage() {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const [settings, offices] = await Promise.all([
    getPayrollSettings().catch(orElse(null)),
    getOfficeLocations().catch(orElse(null)),
  ]);

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Payroll settings</h1>
          <p className="text-muted">PF, ESI, salary structure, tax regime cut-off, TAN and PAN, and professional tax per office</p>
        </div>
      </div>
      <PayrollHrNav current="/payroll/settings" />

      <p className="rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
        Rates and slabs follow the FY 2026-27 rules. Have a chartered accountant confirm them before you rely on these
        payslips. Changes apply to the next payroll run; processed runs keep their numbers.
      </p>

      {settings ? (
        <StatutorySettingsForm settings={settings} />
      ) : (
        <div className="card card-p text-sm text-dark-5 dark:text-dark-6">Couldn&apos;t load the payroll settings. Please try again.</div>
      )}

      <OfficeTaxTable offices={offices} />
    </div>
  );
}
