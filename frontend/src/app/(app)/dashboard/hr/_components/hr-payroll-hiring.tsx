import Link from "next/link";
import type { HrHiring, HrPayroll } from "@/lib/actions/dashboard";
import { HrCard, plural, titleCase, tone } from "./hr-card";

function inr(value: number) {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

function Stat({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div className="rounded-lg bg-gray-1 px-3 py-2 dark:bg-dark-3/40">
      <p className="text-[10px] text-dark-5 dark:text-dark-6">{label}</p>
      <p className="text-sm font-bold text-dark dark:text-white">{value}</p>
    </div>
  );
}

export function HrPayrollCard({ payroll, href }: Readonly<{ payroll: HrPayroll; href: string }>) {
  const started = payroll.status !== "NOT_STARTED";
  const done = payroll.status === "PROCESSED";
  const failed = payroll.status === "FAILED";
  const monthLabel = new Date(Date.UTC(payroll.year, payroll.month - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const badge = done ? tone.emerald : failed ? tone.rose : tone.amber;

  return (
    <HrCard title="Payroll" aside={<span className="ml-auto text-xs text-dark-5 dark:text-dark-6">{monthLabel}</span>}>
      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge}`}>{titleCase(payroll.status)}</span>
      {started ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Stat label="Gross" value={inr(payroll.totalGross)} />
          <Stat label="Net" value={inr(payroll.totalNet)} />
          <Stat label="Payslips" value={String(payroll.payslips)} />
        </div>
      ) : (
        <p className="mt-3 text-xs text-dark-5 dark:text-dark-6">Payroll for {monthLabel} has not been run yet.</p>
      )}
      <Link href={href} className="mt-4 block w-full rounded-lg bg-primary-600 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-primary-700">
        {done ? "View payroll →" : "Run payroll →"}
      </Link>
    </HrCard>
  );
}

export function HrHiringCard({ hiring, href }: Readonly<{ hiring: HrHiring; href: string }>) {
  return (
    <HrCard title="Hiring" href={href}>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Open jobs" value={String(hiring.openJobs)} />
        <Stat label="Active candidates" value={String(hiring.candidatesActive)} />
        <Stat label="Hired this month" value={String(hiring.hiredThisMonth)} />
        <Stat
          label="Avg. time to hire"
          value={hiring.avgDaysToHire === null ? "No data" : plural(Math.round(hiring.avgDaysToHire), "day")}
        />
      </div>
      {hiring.avgDaysToHire === null && (
        <p className="mt-3 text-xs text-dark-5 dark:text-dark-6">No hires in the last 90 days, so there is no time to hire yet.</p>
      )}
    </HrCard>
  );
}
