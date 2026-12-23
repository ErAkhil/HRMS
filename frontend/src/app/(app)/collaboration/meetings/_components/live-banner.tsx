import Link from "next/link";
import type { SerializedMeeting } from "@/lib/actions/meetings";
import { meetingListHref } from "./meeting-list-href";

interface Props {
  meetings: SerializedMeeting[];
  total: number;
  onJoin: (meeting: SerializedMeeting) => void;
}

export function LiveBanner({ meetings, total, onJoin }: Readonly<Props>) {
  if (total === 0) return null;
  const more = total - meetings.length;

  return (
    <div className="overflow-hidden rounded-xl bg-gradient-success p-4 text-white shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-full bg-white/20">
            <span className="size-2.5 animate-pulse rounded-full bg-white" />
          </span>
          <div>
            <p className="text-sm font-semibold">{total} meeting{total !== 1 ? "s" : ""} in progress</p>
            <p className="text-xs text-white/80">
              {meetings.map((m) => m.title).join(" · ")}
              {more > 0 && (
                <>
                  {" · "}
                  <Link href={meetingListHref({ when: "live" })} className="underline hover:text-white">+{more} more</Link>
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {meetings.map((m) => (
            <button
              key={m.id}
              onClick={() => onJoin(m)}
              className="rounded-lg bg-white/20 px-3 py-1.5 text-sm font-semibold text-white hover:bg-white/30"
            >
              Join {m.title.split(" ")[0]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
