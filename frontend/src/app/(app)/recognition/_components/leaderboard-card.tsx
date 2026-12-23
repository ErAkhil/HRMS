import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import type { Leaderboard } from "@/lib/actions/recognition";
import { badgeOf, monthLabel, recognitionHref, shiftMonth } from "./badges";

export function LeaderboardCard({ leaderboard }: Readonly<{ leaderboard: Leaderboard | null }>) {
  if (!leaderboard) {
    return <div className="card card-p text-sm text-muted">Couldn&apos;t load the leaderboard. Please try again.</div>;
  }
  const { month, top, peopleRecognised, totalKudos, badges } = leaderboard;

  return (
    <aside className="card card-p h-fit space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link href={recognitionHref({ month: shiftMonth(month, -1) })} className="btn-secondary px-2" aria-label="Previous month">‹</Link>
        <div className="text-center">
          <h2 className="section-title">Leaderboard</h2>
          <p className="text-muted">{monthLabel(month)}</p>
        </div>
        <Link href={recognitionHref({ month: shiftMonth(month, 1) })} className="btn-secondary px-2" aria-label="Next month">›</Link>
      </div>

      {top.length === 0 ? (
        <p className="text-sm text-muted">Nobody was recognised in {monthLabel(month)}. Kudos given this month will rank people here.</p>
      ) : (
        <>
          <p className="text-sm text-muted">
            Top {top.length} of {peopleRecognised} {peopleRecognised === 1 ? "person" : "people"} recognised in {monthLabel(month)} · {totalKudos} kudos
          </p>
          <ol className="space-y-3">
            {top.map((p, i) => (
              <li key={p.id} className="flex items-center gap-3">
                <span className="w-5 text-right text-sm font-semibold text-muted">{i + 1}</span>
                <Avatar src={p.avatarUrl} name={p.name} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-dark dark:text-white">{p.name}</p>
                  <p className="truncate text-xs text-muted">{p.title}</p>
                </div>
                <span className="badge badge-success">{p.count}</span>
              </li>
            ))}
          </ol>
        </>
      )}

      {badges.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-dark dark:text-white">Badges this month</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {badges.map((b) => {
              const info = badgeOf(b.badge);
              return <li key={b.badge} className={`badge ${info.style}`}>{info.label} · {b.count}</li>;
            })}
          </ul>
        </div>
      )}
    </aside>
  );
}
