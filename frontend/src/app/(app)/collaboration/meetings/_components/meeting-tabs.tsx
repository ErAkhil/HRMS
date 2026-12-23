import Link from "next/link";
import type { MeetingCounts, MeetingTab } from "@/lib/actions/meetings";
import { MEETING_TABS, meetingListHref } from "./meeting-list-href";

const LABELS: Record<MeetingTab, string> = { upcoming: "Upcoming", live: "Live", past: "Past" };

export function MeetingTabs({ when, counts }: Readonly<{ when: MeetingTab; counts: MeetingCounts }>) {
  return (
    <nav aria-label="Meeting tabs" className="flex gap-1 rounded-xl bg-white p-1 shadow-card dark:bg-dark-2">
      {MEETING_TABS.map((key) => {
        const active = when === key;
        const badge = active
          ? "bg-white/20 text-white"
          : key === "live" && counts.live > 0
            ? "bg-emerald-dark text-white"
            : "bg-gray-2 text-dark-5 dark:bg-dark-3 dark:text-dark-6";
        return (
          <Link
            key={key}
            href={meetingListHref({ when: key })}
            scroll={false}
            aria-current={active ? "page" : undefined}
            className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${active ? "bg-primary-600 text-white shadow-sm" : "text-dark-5 hover:bg-gray-2 dark:text-dark-6 dark:hover:bg-dark-3"}`}
          >
            {LABELS[key]}
            <span className={`rounded-full px-1.5 py-0.5 text-xs font-bold ${badge}`}>{counts[key]}</span>
          </Link>
        );
      })}
    </nav>
  );
}
