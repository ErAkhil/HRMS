import Link from "next/link";
import { EmptyText, HrCard, formatDay, plural, tone, type Tone } from "./hr-card";

export type ApprovalRow = { key: string; label: string; count: number; href: string | null; tone: Tone };

type LeaveItem = { id: string; employeeName: string; days: number; leaveType: string; startDate: string };

type Props = Readonly<{
  rows: ApprovalRow[];
  leaveItems: LeaveItem[];
  leaveTotal: number;
}>;

export function HrApprovals({ rows, leaveItems, leaveTotal }: Props) {
  const total = rows.reduce((sum, r) => sum + r.count, 0);

  return (
    <HrCard
      title="Pending Approvals"
      aside={<span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-bold ${tone.rose}`}>{total}</span>}
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {rows.map((row) => {
          const body = (
            <>
              <p className="text-xl font-bold">{row.count}</p>
              <p className="text-[11px] font-semibold opacity-80">{row.label}</p>
            </>
          );
          const cls = `rounded-lg px-3 py-2.5 ${tone[row.tone]}`;
          return row.href ? (
            <Link key={row.key} href={row.href} className={`${cls} transition-opacity hover:opacity-80`}>{body}</Link>
          ) : (
            <div key={row.key} className={cls}>{body}</div>
          );
        })}
      </div>

      <h3 className="mb-1 mt-5 text-xs font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">Leave requests</h3>
      {leaveItems.length === 0 ? (
        <EmptyText>No leave requests waiting for approval.</EmptyText>
      ) : (
        <div>
          {leaveItems.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 border-b border-gray-3 py-2.5 last:border-0 dark:border-dark-3">
              <p className="min-w-0 flex-1 text-xs leading-snug text-dark-5 dark:text-dark-6">
                <span className="font-semibold text-dark dark:text-white">{item.employeeName}</span> requested{" "}
                {plural(item.days, "day")} of {item.leaveType.toLowerCase()} leave from {formatDay(item.startDate)}
              </p>
              <Link
                href="/leave/approvals"
                className="shrink-0 rounded-lg border border-gray-3 bg-white px-3 py-1 text-xs font-medium text-dark hover:bg-gray-2 dark:border-dark-3 dark:bg-dark-2 dark:text-white"
              >
                Review
              </Link>
            </div>
          ))}
          {leaveTotal > leaveItems.length && (
            <p className="pt-2 text-xs text-dark-5 dark:text-dark-6">
              Showing {leaveItems.length} of {leaveTotal}.{" "}
              <Link href="/leave/approvals" className="font-medium text-primary-600 hover:underline dark:text-primary-400">See all</Link>
            </p>
          )}
        </div>
      )}
    </HrCard>
  );
}
