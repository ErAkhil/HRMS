import Link from "next/link";
import type { MyDashboard } from "@/lib/actions/my-dashboard";
import { formatDay, monthName, rupees, weekdayOf } from "./my-dashboard-format";

interface Props {
  payslip: MyDashboard["latestPayslip"];
  holidays: MyDashboard["holidaysAhead"];
}

function LatestPayslip({ payslip, payrollAvailable }: Readonly<{ payslip: Props["payslip"]; payrollAvailable: boolean }>) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <h3 className="section-title">Latest payslip</h3>
        {payrollAvailable && <Link href="/payroll/payslips" className="text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400">
          All payslips
        </Link>}
      </div>
      {payslip ? (
        <div className="mt-3 rounded-lg bg-gradient-ai-soft px-3 py-2.5">
          <p className="text-muted">{monthName(payslip.month, payslip.year)} · net pay</p>
          <p className="text-2xl font-bold text-primary-600 dark:text-primary-300">{rupees(payslip.net)}</p>
          <p className="text-muted">Gross {rupees(payslip.gross)}</p>
        </div>
      ) : (
        <p className="mt-3 text-sm text-dark-5 dark:text-dark-6">No payslip has been issued to you yet.</p>
      )}
    </div>
  );
}

function NextHolidays({ holidays }: Readonly<{ holidays: Props["holidays"] }>) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <h3 className="section-title">Next holidays</h3>
        <Link href="/leave/holidays" className="text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400">
          Holiday list
        </Link>
      </div>
      {holidays.length === 0 ? (
        <p className="mt-3 text-sm text-dark-5 dark:text-dark-6">No upcoming company holidays are on the calendar.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {holidays.map((h) => (
            <li key={`${h.date}-${h.name}`} className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium text-dark dark:text-white">{h.name}</span>
              <span className="shrink-0 text-muted">
                {weekdayOf(h.date)}, {formatDay(h.date)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** payrollAvailable: payroll is a Pro feature, so a Basic company sees a payslip only if one was issued before a downgrade. */
export function MyPayHolidaysCard({ payslip, holidays, payrollAvailable }: Readonly<Props & { payrollAvailable: boolean }>) {
  const showPay = payrollAvailable || !!payslip;
  return (
    <div className="flex h-full flex-col gap-5 card-p">
      {showPay && <LatestPayslip payslip={payslip} payrollAvailable={payrollAvailable} />}
      <div className={showPay ? "border-t border-stroke pt-4 dark:border-dark-3" : ""}>
        <NextHolidays holidays={holidays} />
      </div>
    </div>
  );
}
