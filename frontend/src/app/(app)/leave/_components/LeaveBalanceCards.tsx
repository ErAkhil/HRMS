import type { SerializedLeaveBalance } from "@/lib/actions/leave";
import { formatDays, formatLeaveDate, leaveTypeBar } from "@/lib/leave-format";

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function BalanceCard({ b }: Readonly<{ b: SerializedLeaveBalance }>) {
  const allowance = b.allowance ?? 0;
  const usedPct = allowance > 0 ? Math.min(100, ((b.used + b.pending) / allowance) * 100) : 0;
  return (
    <div className="rounded-xl bg-white p-5 shadow-card dark:bg-dark-2 dark:border dark:border-dark-3">
      <div className="flex items-start justify-between gap-2 mb-2">
        <p className="text-xs font-medium text-dark-5 dark:text-dark-6">{b.label}</p>
        <span className="text-xs text-dark-5 dark:text-dark-6 whitespace-nowrap">{fmt(b.used)}/{fmt(allowance)} used</span>
      </div>
      <p className="text-2xl font-bold text-dark dark:text-white">
        {fmt(b.remaining ?? 0)}
        <span className="text-sm font-normal text-dark-5 dark:text-dark-6 ml-1">days left</span>
      </p>
      <div className="mt-3 h-1.5 rounded-full bg-gray-3 dark:bg-dark-3 overflow-hidden">
        <div className={`h-full rounded-full ${leaveTypeBar(b.leaveType)}`} style={{ width: `${usedPct}%` }} />
      </div>
      <div className="mt-2 space-y-0.5 text-[11px] text-dark-5 dark:text-dark-6">
        {b.pending > 0 && <p>{formatDays(b.pending)} pending approval</p>}
        {b.carried > 0 && <p>Includes {formatDays(b.carried)} carried over</p>}
        {b.nextCredit && <p>+{fmt(b.nextCredit.amount)} on {formatLeaveDate(b.nextCredit.date)} · {fmt(b.yearAllowance ?? 0)}/yr</p>}
      </div>
    </div>
  );
}

interface LeaveBalanceCardsProps {
  balances: SerializedLeaveBalance[];
}

export function LeaveBalanceCards({ balances }: Readonly<LeaveBalanceCardsProps>) {
  const limited = balances.filter((b) => !b.unlimited);
  const unlimitedUsed = balances.filter((b) => b.unlimited && b.used + b.pending > 0);

  if (limited.length === 0) {
    return (
      <div className="rounded-xl bg-white p-5 shadow-card dark:bg-dark-2 dark:border dark:border-dark-3 text-center text-sm text-dark-5 dark:text-dark-6">
        No leave balances found for this year.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {limited.map((b) => <BalanceCard key={b.leaveType} b={b} />)}
      </div>
      {unlimitedUsed.length > 0 && (
        <p className="text-xs text-dark-5 dark:text-dark-6">
          This year: {unlimitedUsed.map((b) => `${b.label} ${fmt(b.used)}${b.pending ? ` (+${fmt(b.pending)} pending)` : ""}`).join(" · ")}
        </p>
      )}
    </div>
  );
}
