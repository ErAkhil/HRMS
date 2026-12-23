import type { MyAttendanceDay, TimeSpan } from "@/lib/actions/attendance";

export type TimelineKind = "worked" | "away" | "break" | "on-break";
export type TimelinePiece = { kind: TimelineKind; start: number; end: number; left: number; width: number };
export type Timeline = {
  start: number;
  end: number;
  pieces: TimelinePiece[];
  /** Where "now" sits on the bar while clocked in, as a percentage. */
  nowAt: number | null;
  /** The scheduled start and end, as percentages, when work ran outside them. */
  shiftMarks: { at: number; label: string; time: number }[];
  breakMs: number;
  breakCount: number;
  awayMs: number;
  /** Break minutes on the record with no saved times (taken before break times were kept). */
  untimedBreakMinutes: number;
};

const toSpan = (s: TimeSpan) => ({ start: Date.parse(s.start), end: Date.parse(s.end) });
const length = (spans: { start: number; end: number }[]) => spans.reduce((sum, s) => sum + Math.max(0, s.end - s.start), 0);

/** The bar covers the shift, stretched to fit a clock-in before it or work after it. */
export function buildTimeline(day: NonNullable<MyAttendanceDay>, now: number): Timeline | null {
  const record = day.record;
  if (!record?.checkIn) return null;
  const checkIn = Date.parse(record.checkIn);
  const workEnd = record.checkOut ? Date.parse(record.checkOut) : now;
  const start = Math.min(Date.parse(day.schedule.startsAt), checkIn);
  const end = Math.max(Date.parse(day.schedule.endsAt), workEnd);
  const total = end - start;
  if (!(total > 0)) return null;
  const shiftStart = Date.parse(day.schedule.startsAt);
  const shiftEnd = Date.parse(day.schedule.endsAt);
  const shiftMarks = [
    ...(shiftStart > start ? [{ at: ((shiftStart - start) / total) * 100, label: "Shift starts", time: shiftStart }] : []),
    ...(shiftEnd < end ? [{ at: ((shiftEnd - start) / total) * 100, label: "Shift ends", time: shiftEnd }] : []),
  ];

  const breaks = (record.breaks ?? []).map(toSpan);
  const away = (record.away ?? []).map(toSpan);
  const running = !record.checkOut && record.breakStartedAt ? { start: Date.parse(record.breakStartedAt), end: now } : null;
  const place = (kind: TimelineKind, s: { start: number; end: number }): TimelinePiece => {
    const from = Math.max(start, s.start);
    const to = Math.min(end, Math.max(from, s.end));
    return { kind, start: from, end: to, left: ((from - start) / total) * 100, width: ((to - from) / total) * 100 };
  };

  const breakMs = length(breaks) + (running ? length([running]) : 0);
  const awayMs = length(away);
  const savedMinutes = breaks.reduce((sum, b) => sum + Math.round((b.end - b.start) / 60_000), 0);
  return {
    start,
    end,
    // Later pieces draw on top: breaks and away time sit over the worked span.
    pieces: [
      place("worked", { start: checkIn, end: workEnd }),
      ...away.map((s) => place("away", s)),
      ...breaks.map((s) => place("break", s)),
      ...(running ? [place("on-break", running)] : []),
    ],
    nowAt: record.checkOut ? null : ((now - start) / total) * 100,
    shiftMarks,
    breakMs,
    breakCount: breaks.length + (running ? 1 : 0),
    awayMs,
    untimedBreakMinutes: Math.max(0, record.breakMinutes - savedMinutes),
  };
}

export function formatSpan(ms: number) {
  const minutes = Math.round(ms / 60_000);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}
