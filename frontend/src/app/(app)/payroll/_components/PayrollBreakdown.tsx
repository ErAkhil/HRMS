import type { PayslipRow } from "@/lib/actions/payroll";

interface Stats {
  totalGross: number;
  totalNet: number;
  totalDeductions: number;
  employeeCount: number;
  month: string;
}

function fmt(n: number) {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

const sum = (rows: PayslipRow[], key: keyof Pick<PayslipRow, "basicSalary" | "hra" | "allowances" | "taxDeduction" | "pfDeduction" | "otherDeductions">) =>
  rows.reduce((total, r) => total + r[key], 0);

const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

export function PayrollBreakdown({ stats, payslips }: { stats?: Stats; payslips: PayslipRow[] }) {
  if (!stats || payslips.length === 0) {
    return (
      <div className="rounded-xl bg-white p-5 shadow-card dark:bg-dark-2 dark:border dark:border-dark-3 h-full flex items-center justify-center">
        <p className="text-sm text-dark-5 dark:text-dark-6 text-center">No payroll data yet.<br />Run payroll to see breakdown.</p>
      </div>
    );
  }

  const gross = stats.totalGross;
  const deductions = stats.totalDeductions;
  const net = stats.totalNet;

  const basic = sum(payslips, "basicSalary");
  const hra = sum(payslips, "hra");
  const allowances = sum(payslips, "allowances");
  const tax = sum(payslips, "taxDeduction");
  const pf = sum(payslips, "pfDeduction");
  const other = sum(payslips, "otherDeductions");

  const earnings = [
    { label: "Basic Salary", amount: basic, pct: share(basic, gross), color: "text-primary-600", barColor: "bg-primary-500" },
    { label: "HRA", amount: hra, pct: share(hra, gross), color: "text-violet-dark", barColor: "bg-violet-500" },
    { label: "Allowances", amount: allowances, pct: share(allowances, gross), color: "text-sky-dark", barColor: "bg-sky-500" },
  ];

  const deductionItems = [
    { label: "Income Tax (TDS)", amount: tax, pct: share(tax, deductions), barColor: "bg-rose-500" },
    { label: "Provident Fund", amount: pf, pct: share(pf, deductions), barColor: "bg-amber-500" },
    ...(other > 0 ? [{ label: "Other Deductions", amount: other, pct: share(other, deductions), barColor: "bg-gray-400" }] : []),
  ];

  const segments = [
    { pct: Math.round(share(basic, gross)), color: "#6366F1" },
    { pct: Math.round(share(hra, gross)), color: "#8B5CF6" },
    { pct: Math.round(share(allowances, gross)), color: "#0EA5E9" },
  ];
  const r = 38;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="rounded-xl bg-white p-5 shadow-card dark:bg-dark-2 dark:border dark:border-dark-3 h-full">
      <h3 className="text-sm font-semibold text-dark dark:text-white mb-4">Salary Breakdown</h3>

      <div className="flex items-center justify-center mb-5">
        <div className="relative flex h-28 w-28 items-center justify-center">
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
            {segments.map((seg, i) => {
              const dashLen = (seg.pct / 100) * circumference;
              const el = (
                <circle
                  key={i}
                  cx={50} cy={50} r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="14"
                  strokeDasharray={`${dashLen} ${circumference - dashLen}`}
                  strokeDashoffset={(-offset * circumference) / 100}
                />
              );
              offset += seg.pct;
              return el;
            })}
          </svg>
          <div className="absolute flex flex-col items-center">
            <span className="text-sm font-bold text-dark dark:text-white">{fmt(gross)}</span>
            <span className="text-[10px] text-dark-5 dark:text-dark-6">Gross</span>
          </div>
        </div>
      </div>

      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">Earnings</p>
      <div className="space-y-2.5 mb-4">
        {earnings.map((item) => (
          <div key={item.label}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-dark-5 dark:text-dark-6">{item.label}</span>
              <span className={`text-xs font-semibold ${item.color}`}>{fmt(item.amount)}</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-gray-3 dark:bg-dark-3 overflow-hidden">
              <div className={`h-full rounded-full ${item.barColor}`} style={{ width: `${item.pct}%` }} />
            </div>
          </div>
        ))}
      </div>

      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">Deductions</p>
      <div className="space-y-2.5 mb-4">
        {deductionItems.map((item) => (
          <div key={item.label}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-dark-5 dark:text-dark-6">{item.label}</span>
              <span className="text-xs font-semibold text-rose-dark dark:text-rose">{fmt(item.amount)}</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-gray-3 dark:bg-dark-3 overflow-hidden">
              <div className={`h-full rounded-full ${item.barColor}`} style={{ width: `${item.pct}%` }} />
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-lg bg-emerald-light dark:bg-emerald-dark/20 p-3 text-center">
        <p className="text-xs text-dark-5 dark:text-dark-6">Net Pay</p>
        <p className="text-lg font-bold text-emerald-dark dark:text-emerald">{fmt(net)}</p>
      </div>
    </div>
  );
}
