import { Avatar } from "@/components/ui/avatar";
import { RelativeTime } from "@/components/ui/relative-time";
import type { KudosItem } from "@/lib/actions/recognition";
import { badgeOf } from "./badges";

export function KudosFeed({ kudos, loadFailed }: Readonly<{ kudos: KudosItem[]; loadFailed: boolean }>) {
  if (kudos.length === 0) {
    return (
      <p className="px-5 py-10 text-center text-sm text-muted">
        {loadFailed ? "Couldn't load kudos. Please try again." : "No kudos yet. Be the first to thank a colleague for their work."}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-gray-3 dark:divide-dark-3">
      {kudos.map((k) => {
        const badge = badgeOf(k.badge);
        return (
          <li key={k.id} className="flex gap-3 px-5 py-4">
            <Avatar src={k.to.avatarUrl} name={k.to.name} size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="font-semibold text-dark dark:text-white">{k.to.name}</span>
                <span className="text-muted">{k.to.title}</span>
                <span className={`badge ${badge.style}`}>{badge.label}</span>
              </div>
              <p className="mt-1 whitespace-pre-line break-words text-sm text-dark dark:text-white">{k.message}</p>
              <p className="mt-1 text-xs text-muted">
                From {k.from.name} · <RelativeTime value={k.createdAt} />
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
