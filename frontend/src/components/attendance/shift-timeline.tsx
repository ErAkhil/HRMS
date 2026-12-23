"use client";

import { useEffect, useState } from "react";
import type { MyAttendanceDay } from "@/lib/actions/attendance";
import { buildTimeline, formatSpan, type TimelineKind } from "@/lib/shift-timeline";

const COLOR: Record<TimelineKind, string> = {
  worked: "bg-emerald",
  away: "bg-gray-5 dark:bg-dark-5",
  break: "bg-amber",
  "on-break": "bg-amber animate-pulse",
};
const LABEL: Record<TimelineKind, string> = { worked: "Working", away: "Away", break: "Break", "on-break": "On a break" };

const clock = (t: number) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

function Key({ kind, text }: Readonly<{ kind: TimelineKind; text: string }>) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2 w-2 rounded-full ${COLOR[kind]}`} aria-hidden />
      {text}
    </span>
  );
}

/** Today's shift as one bar: worked time, each break at its real time, and a live piece while on a break. */
export function ShiftTimeline({ day, className = "" }: Readonly<{ day: NonNullable<MyAttendanceDay>; className?: string }>) {
  // Set after mount so the server and browser render the same markup.
  const [now, setNow] = useState<number | null>(null);
  const open = !!day.record?.checkIn && !day.record.checkOut;

  useEffect(() => {
    setNow(Date.now());
    if (!open) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [open, day.record?.breakStartedAt]);

  const timeline = now === null ? null : buildTimeline(day, now);
  if (!timeline) return null;

  return (
    <div className={className}>
      <div
        className="relative h-3 overflow-hidden rounded-full bg-gray-2 dark:bg-dark-3"
        role="img"
        aria-label={`Shift from ${clock(timeline.start)} to ${clock(timeline.end)}. Breaks ${formatSpan(timeline.breakMs)}.`}
      >
        {timeline.pieces.map((p) => (
          <span
            key={`${p.kind}-${p.start}`}
            title={`${LABEL[p.kind]} ${clock(p.start)} – ${p.kind === "on-break" ? "now" : clock(p.end)}`}
            className={`absolute inset-y-0 ${COLOR[p.kind]}`}
            style={{ left: `${p.left}%`, width: `max(${p.width}%, 2px)` }}
          />
        ))}
        {timeline.shiftMarks.map((m) => (
          <span
            key={m.label}
            title={`${m.label} ${clock(m.time)}`}
            className="absolute inset-y-0 w-0.5 bg-white/90 dark:bg-dark-2"
            style={{ left: `${m.at}%` }}
          />
        ))}
        {timeline.nowAt !== null && (
          <span className="absolute inset-y-0 w-0.5 bg-dark dark:bg-white" style={{ left: `${Math.min(timeline.nowAt, 99.5)}%` }} aria-hidden />
        )}
      </div>
      <div className="relative mt-1 h-4 text-[11px] text-dark-5 dark:text-dark-6">
        <span className="absolute left-0">{clock(timeline.start)}</span>
        {timeline.shiftMarks
          .filter((m) => m.at > 15 && m.at < 80)
          .map((m) => (
            <span key={m.label} className="absolute -translate-x-1/2" style={{ left: `${m.at}%` }}>{clock(m.time)}</span>
          ))}
        <span className="absolute right-0">{clock(timeline.end)}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-dark-5 dark:text-dark-6">
        <Key kind="worked" text="Worked" />
        {timeline.breakCount > 0 && (
          <Key kind="break" text={`${timeline.breakCount === 1 ? "1 break" : `${timeline.breakCount} breaks`} · ${formatSpan(timeline.breakMs)}`} />
        )}
        {timeline.awayMs > 0 && <Key kind="away" text={`Away · ${formatSpan(timeline.awayMs)}`} />}
        {timeline.untimedBreakMinutes > 0 && <span>+{timeline.untimedBreakMinutes} min of breaks with no saved time</span>}
      </div>
    </div>
  );
}
