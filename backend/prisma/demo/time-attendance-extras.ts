import type { CorrectionStatus, IdleCategory, Prisma } from "@prisma/client";
import type { ExpectedDay } from "../../src/attendance/attendance-status.logic";
import { zonedInstant } from "../../src/attendance/attendance-time";
import { isDeducted, minutesOf } from "../../src/attendance/idle/idle.logic";
import { addDays, demoId, rng, toDate } from "./context";
import type { DayInput, Kind } from "./time-attendance-day";
import { firstApprover, hoursLater, pastInstant } from "./time-util";

export type IdleOut = { idle: Prisma.IdlePeriodCreateManyInput[]; alerts: Prisma.IdleAlertCreateManyInput[] };

const CATEGORIES: readonly IdleCategory[] = ["MEETING", "MEETING", "CALL", "WORK", "BREAK", "AWAY", "AWAY", "OTHER", "SKIPPED"];
const IDLE_REASONS: Record<IdleCategory, readonly (string | null)[]> = {
  MEETING: ["Sprint planning in the conference room", "1:1 with my manager", "Design review", "Team stand-up ran long"],
  CALL: ["Call with the vendor", "Customer escalation call", "Interview panel on the phone"],
  WORK: ["Whiteboard session", "Reading the printed contract", "Testing on the device lab phones"],
  BREAK: ["Coffee break", "Tea with the team", null],
  AWAY: ["Stepped out for a personal call", "Bank work nearby", "Picked up my child from school"],
  OTHER: ["Helping a colleague set up a laptop", "Fire drill"],
  SKIPPED: [null],
};

/** Idle stretches answered (or skipped) on about a fifth of tracked days, with the alerts the app raises for them. */
export function buildIdle(
  i: DayInput, r: ReturnType<typeof rng>, recordId: string,
  day: { inMin: number; outMin: number; lunch?: [number, number]; tea?: [number, number] },
): IdleOut {
  if (!r.chance(0.22)) return { idle: [], alerts: [] };
  const { t, e } = i;
  const windows: [number, number][] = [
    [day.inMin + 50, (day.lunch?.[0] ?? day.outMin) - 10],
    [(day.lunch?.[1] ?? day.inMin + 200) + 20, (day.tea?.[0] ?? day.outMin) - 15],
    [(day.tea?.[1] ?? day.outMin) + 15, day.outMin - 20],
  ];
  const at = (m: number) => zonedInstant(i.day, m, t.org.timezone);
  const idle: Prisma.IdlePeriodCreateManyInput[] = [];
  for (const [ws, we] of windows) {
    const len = we - ws;
    if (len < 25 || !r.chance(0.6)) continue;
    const category = r.pick(CATEGORIES);
    const dur = Math.min(len - 5, category === "AWAY" ? r.int(20, 55) : r.int(6, 40));
    const s = ws + r.int(0, len - dur);
    const span = { start: at(s), end: at(s + dur) };
    idle.push({
      id: demoId("idle", e.id, i.day, s), orgId: t.org.id, employeeId: e.id, recordId, date: toDate(i.day), ...span, minutes: minutesOf(span),
      category, reason: r.pick(IDLE_REASONS[category]), deducted: isDeducted(category), source: r.chance(0.3) ? "GAP" : "IDLE",
    });
  }
  const deducted = idle.filter((p) => p.deducted).reduce((sum, p) => sum + p.minutes, 0);
  const skipped = idle.filter((p) => p.category === "SKIPPED").reduce((sum, p) => sum + p.minutes, 0);
  const wanted: ["LONG_IDLE" | "SKIPPED", number][] = [];
  if (deducted >= t.settings.idleAlertMinutes) wanted.push(["LONG_IDLE", deducted]);
  if (skipped > 0) wanted.push(["SKIPPED", skipped]);
  const resolver = firstApprover(t, e);
  const alerts = wanted.map(([type, minutes]): Prisma.IdleAlertCreateManyInput => {
    const resolved = !!resolver && i.day < addDays(i.today, -2) && r.chance(0.7);
    const createdAt = at(day.outMin);
    return {
      id: demoId("idlealert", e.id, i.day, type), orgId: t.org.id, employeeId: e.id, date: toDate(i.day), type, minutes, createdAt,
      resolvedAt: resolved ? pastInstant(addDays(i.day, 1), "10:15", i.now) : null, resolvedBy: resolved ? resolver : null,
    };
  });
  return { idle, alerts };
}

const REASONS = {
  regularized: ["Forgot to clock out after the evening release call", "Clocked out from my phone but it didn't register", "Portal was down when I left the office"],
  forgot: ["Forgot to clock out before leaving", "Left in a hurry for a family emergency and missed the clock-out", "Laptop died before I could clock out"],
  late: ["I was in by 9; the biometric scanner at the gate wasn't working", "Was in a client call from the car park, reached my desk later"],
  absent: ["Worked from the client site and couldn't clock in", "Was at the vendor's office all day for the audit", "Phone battery died, I was in office all day"],
};

/** Attendance corrections (PRO): approved ones explain a regularized day, pending ones wait in the manager's queue. */
export function buildCorrection(
  i: DayInput, kind: Kind, exp: ExpectedDay, times: { checkIn: Date; checkOut: Date; breakMinutes: number } | null,
): Prisma.AttendanceCorrectionCreateManyInput | null {
  const { t, e, day, today, now } = i;
  if (!t.advanced) return null;
  const decider = firstApprover(t, e);
  if (!decider) return null;
  const r = rng(`corr:${e.id}:${day}`);
  const recent = day >= addDays(today, -31) && day < today;
  const at = (m: number) => zonedInstant(day, m, t.org.timezone);
  let row: { status: CorrectionStatus; checkIn: Date; checkOut: Date; breakMinutes: number; reason: string; note?: string | null } | null = null;
  if (kind === "regularized" && times && day < addDays(today, -1)) {
    row = { status: "APPROVED", ...times, reason: r.pick(REASONS.regularized), note: r.pick([null, "Verified with the access logs."]) };
  } else if (kind === "forgot" && times && recent && r.chance(0.65)) {
    row = { status: r.chance(0.12) ? "CANCELLED" : "PENDING", checkIn: times.checkIn, checkOut: at(exp.end + r.int(0, 40)), breakMinutes: times.breakMinutes, reason: r.pick(REASONS.forgot) };
  } else if (kind === "late" && times && r.chance(0.07)) {
    row = {
      status: "REJECTED", checkIn: at(exp.start - 5), checkOut: times.checkOut, breakMinutes: times.breakMinutes, reason: r.pick(REASONS.late),
      note: "The access logs show you came in later. Talk to me if they're wrong.",
    };
  } else if (kind === "absent" && recent && r.chance(0.4)) {
    row = { status: "PENDING", checkIn: at(exp.start + r.int(-10, 10)), checkOut: at(exp.end + r.int(0, 30)), breakMinutes: 45, reason: r.pick(REASONS.absent) };
  }
  if (!row) return null;
  const createdAt = pastInstant(addDays(day, 1), "09:40", now);
  const decided = row.status === "APPROVED" || row.status === "REJECTED";
  const decidedAt = decided ? hoursLater(createdAt, r.int(2, 30), now) : null;
  return {
    id: demoId("corr", e.id, day), orgId: t.org.id, employeeId: e.id, date: toDate(day), checkIn: row.checkIn, checkOut: row.checkOut,
    breakMinutes: row.breakMinutes, reason: row.reason, status: row.status, decidedBy: decided ? decider : null, decidedAt,
    decisionNote: decided ? row.note ?? null : null, createdAt, updatedAt: decidedAt ?? createdAt,
  };
}
