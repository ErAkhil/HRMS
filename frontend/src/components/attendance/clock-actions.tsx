"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkIn, checkOut, endBreak, startBreak, type MyAttendanceDay } from "@/lib/actions/attendance";
import { getAttendanceCoordinates, tryAttendanceCoordinates } from "@/lib/attendance-geolocation";
import { runAction } from "@/lib/run-action";

type Props = { day: NonNullable<MyAttendanceDay>; onMessage: (message: string) => void; compact?: boolean };

/** Clock in/out and break buttons. Location is sent when the browser gives it; only required if the org says so. */
export function ClockActions({ day, onMessage, compact = false }: Readonly<Props>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const record = day.record;
  const clockedIn = !!record?.checkIn && !record.checkOut;
  const onBreak = clockedIn && !!record?.breakStartedAt;
  const done = !!record?.checkOut;

  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>, success: string) {
    startTransition(async () => {
      const outcome = await runAction(action);
      onMessage(outcome.ok ? success : outcome.message);
      // A refusal often means another tab already changed the day ("Already checked in"): show it as it is now.
      router.refresh();
    });
  }

  async function coords() {
    if (!day.requireLocation) return tryAttendanceCoordinates();
    try {
      return await getAttendanceCoordinates();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : "Location is required");
      return undefined;
    }
  }

  function clock(kind: "in" | "out") {
    run(async () => {
      const c = await coords();
      if (c === undefined) return { ok: false, error: "Location is required to clock in or out" };
      return kind === "in" ? checkIn(c) : checkOut(c);
    }, kind === "in" ? "Clocked in" : "Clocked out");
  }

  const size = compact ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm";
  if (done) {
    return (
      <span className={`rounded-lg bg-emerald-light font-semibold text-emerald-dark dark:bg-emerald-dark/20 dark:text-emerald ${size}`}>
        Done for today ✓
      </span>
    );
  }
  if (day.leave.fullDayOff) return <span className="badge badge-info">On leave today</span>;
  if (!clockedIn && (record?.status === "ON_LEAVE" || record?.status === "ON_DUTY")) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {!clockedIn && (
        <button type="button" onClick={() => clock("in")} disabled={isPending} className={`btn-primary disabled:opacity-60 ${compact ? size : ""}`}>
          {isPending ? "Processing…" : "Clock In"}
        </button>
      )}
      {clockedIn && (
        <button
          type="button"
          onClick={() => run(onBreak ? endBreak : startBreak, onBreak ? "Break ended" : "Break started")}
          disabled={isPending}
          className={`btn-secondary disabled:opacity-60 ${compact ? size : ""}`}
        >
          {onBreak ? "End Break" : "Start Break"}
        </button>
      )}
      {clockedIn && (
        <button
          type="button"
          onClick={() => clock("out")}
          disabled={isPending || onBreak}
          title={onBreak ? "End your break first" : undefined}
          className={`rounded-lg bg-amber font-semibold text-white hover:bg-amber-dark disabled:opacity-60 ${size}`}
        >
          {isPending ? "Processing…" : "Clock Out"}
        </button>
      )}
    </div>
  );
}

/** Late / early / long-break flags for a closed or running day (PRO). */
export function PunctualityFlags({ record }: Readonly<{ record: NonNullable<MyAttendanceDay>["record"] }>) {
  if (!record) return null;
  const flags = [
    record.lateMinutes ? `Late by ${record.lateMinutes} min` : null,
    record.earlyMinutes ? `Left ${record.earlyMinutes} min early` : null,
    record.overBreakMinutes ? `Break over by ${record.overBreakMinutes} min` : null,
    record.autoClockedOut ? "Clocked out automatically" : null,
    record.regularized ? "Corrected" : null,
  ].filter((f): f is string => f !== null);
  if (!flags.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {flags.map((f) => <span key={f} className="badge badge-warning">{f}</span>)}
    </div>
  );
}
