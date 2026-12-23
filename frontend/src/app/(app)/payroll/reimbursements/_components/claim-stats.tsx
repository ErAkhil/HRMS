import type { ClaimSummary } from "@/lib/actions/reimbursements";

const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

export function ClaimStats({ summary }: Readonly<{ summary: ClaimSummary }>) {
  const cards = [
    { label: "Pending Claims", value: summary.pending.count, sub: `${rupees(summary.pending.amount)} awaiting review`, color: "text-amber-dark", bg: "bg-amber-light dark:bg-amber-dark/20", icon: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" },
    { label: "Approved", value: summary.approved.count, sub: `${rupees(summary.approved.amount)} approved`, color: "text-emerald-dark dark:text-emerald", bg: "bg-emerald-light dark:bg-emerald-dark/20", icon: "M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" },
    { label: "Total Claims", value: summary.count, sub: "All time", color: "text-primary-600 dark:text-primary-300", bg: "bg-primary-50 dark:bg-primary-900/20", icon: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {cards.map((s) => (
        <div key={s.label} className="card-p">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-muted">{s.label}</p>
              <p className="mt-1 text-2xl font-bold text-dark dark:text-white">{s.value}</p>
              <p className={`mt-0.5 text-xs ${s.color}`}>{s.sub}</p>
            </div>
            <span className={`flex h-10 w-10 items-center justify-center rounded-lg ${s.bg}`}>
              <svg className={`h-5 w-5 ${s.color}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={s.icon} />
              </svg>
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
