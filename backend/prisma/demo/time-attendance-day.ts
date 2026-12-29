import type { AttendanceStatus, LocationType, Prisma } from "@prisma/client";
import {
  checkOutStatus, earlyBy, expectedDay, hasPunctuality, lateBy, overBreakBy, statusAfterCheckIn, workedMinutes,
} from "../../src/attendance/attendance-status.logic";
import { breakMinutesBetween } from "../../src/attendance/break-periods.logic";
import { DAY_END_MINUTES, MINUTES_IN_DAY, zonedInstant } from "../../src/attendance/attendance-time";
import { NO_SHOW } from "../../src/attendance/absence-notes";
import { demoId, rng, toDate } from "./context";
import type { TimeEmp, TimeOrg } from "./time-data";
import type { Mark } from "./time-leave";
import { buildCorrection, buildIdle, type IdleOut } from "./time-attendance-extras";
import { isWorking, round2 } from "./time-util";

export type Habit = { lateP: number; remoteP: number };
export type DayInput = {
  t: TimeOrg; e: TimeEmp; day: string; mark: Mark | undefined; today: string; now: Date; nowMin: number; habit: Habit;
  /** Minutes worked on an off day that earned a comp-off. */
  offDayWork?: number;
};
export type Kind = "normal" | "late" | "early" | "short" | "forgot" | "regularized" | "remote" | "onDuty" | "absent" | "halfLeave" | "offDay";
export type DayOut = {
  kind: Kind;
  record: Prisma.AttendanceRecordCreateManyInput;
  breaks: Prisma.BreakPeriodCreateManyInput[];
  correction: Prisma.AttendanceCorrectionCreateManyInput | null;
} & IdleOut;

const DUTY_NOTES = ["Client visit at the customer's office", "Vendor audit at the warehouse", "Training at the partner's campus", "Bank and statutory filings"];

function pickKind(r: ReturnType<typeof rng>, i: DayInput, overnight: boolean): Kind {
  if (!isWorking(i.t, i.day)) return "offDay";
  if (i.mark?.kind === "remote") return "remote";
  if (i.mark?.kind === "half") return "halfLeave";
  const x = r.next();
  const table: [Kind, number][] = [
    ["absent", 0.012], ["onDuty", 0.02], ["remote", i.habit.remoteP], ["short", 0.015], ["forgot", overnight ? 0 : 0.02],
    ["regularized", i.t.advanced ? 0.015 : 0], ["late", i.habit.lateP], ["early", 0.05],
  ];
  let sum = 0;
  for (const [kind, p] of table) if (x < (sum += p)) return kind;
  return "normal";
}

/** One person's attendance for one day, shaped the way clock-in, breaks, clock-out and the day-end job leave it. */
export function buildDay(i: DayInput): DayOut | null {
  const { t, e, day } = i;
  const id = demoId("att", e.id, day);
  const base = { id, employeeId: e.id, date: toDate(day) };
  const empty = { breaks: [], correction: null, idle: [], alerts: [] };
  if (i.mark?.kind === "off") return { kind: "normal", record: { ...base, status: "ON_LEAVE" }, ...empty };
  if (day > i.today || i.mark?.kind === "held") return null;
  if (!isWorking(t, day) && !i.offDayWork) return null;

  const r = rng(`att:${e.id}:${day}`);
  const halfOff = i.mark?.kind === "half" ? i.mark.period : null;
  const exp = expectedDay(e.rule, halfOff);
  const overnight = exp.end > MINUTES_IN_DAY;
  const isToday = day === i.today;
  let kind = pickKind(r, i, overnight);
  if (isToday && ["absent", "forgot", "short", "regularized"].includes(kind)) kind = "normal";
  if (isToday && r.chance(0.1)) return null;
  if (kind === "absent") {
    const record = { ...base, status: "ABSENT" as const, notes: NO_SHOW };
    return { kind, record, ...empty, correction: buildCorrection(i, kind, exp, null) };
  }

  const grace = e.rule.lateGraceMinutes;
  const inMin = kind === "offDay" ? exp.start + r.int(30, 90)
    : kind === "late" ? exp.start + r.int(grace + 1, grace + 70)
      : exp.start + r.int(-25, Math.max(-20, grace - 3));
  let outMin = exp.end + r.int(-Math.min(5, e.rule.earlyGraceMinutes), 55);
  if (kind === "early") outMin = exp.end - r.int(e.rule.earlyGraceMinutes + 5, 100);
  if (kind === "short") outMin = inMin + r.int(150, Math.max(160, t.settings.minHours * 60 - 25));
  if (kind === "forgot") outMin = DAY_END_MINUTES;
  if (kind === "offDay") outMin = inMin + (i.offDayWork ?? 0) + 30;
  if (kind === "halfLeave") outMin = exp.end + r.int(-3, 25);
  if (isToday && inMin >= i.nowMin - 2) return null;
  const open = isToday && outMin > i.nowMin;

  const breaks: [number, number][] = [];
  const fits = (s: number, en: number) => s > inMin + 30 && en < (kind === "forgot" ? exp.end : outMin) - 15;
  if (kind !== "short" && kind !== "halfLeave") {
    const ls = exp.start + 240 + r.int(-30, 30);
    const le = ls + (kind === "offDay" ? 30 : r.chance(0.1) ? r.int(65, 95) : r.int(25, 58));
    if (fits(ls, le)) breaks.push([ls, le]);
    const ts = exp.start + 420 + r.int(-20, 20);
    if (kind !== "offDay" && r.chance(0.45) && fits(ts, ts + 15)) breaks.push([ts, ts + r.int(10, 18)]);
  }
  const at = (m: number) => zonedInstant(day, m, t.org.timezone);
  const closed = breaks.filter(([, en]) => !open || en < i.nowMin);
  const running = open ? breaks.find(([s, en]) => s < i.nowMin && en >= i.nowMin) : undefined;
  const breakRows = closed.map(([s, en]) => ({ id: demoId("brk", e.id, day, s), recordId: id, start: at(s), end: at(en), minutes: breakMinutesBetween(at(s), at(en)) }));
  const breakMinutes = breakRows.reduce((sum, b) => sum + b.minutes, 0);

  const working = kind !== "offDay";
  const remote = kind === "remote";
  const status0: AttendanceStatus = kind === "onDuty" ? "ON_DUTY" : statusAfterCheckIn(undefined, { remote, lateMinutes: 0 });
  const punctual = working && hasPunctuality(status0, halfOff);
  const late = punctual ? lateBy(inMin, exp, grace) : 0;
  const statusIn: AttendanceStatus = kind === "onDuty" ? "ON_DUTY" : statusAfterCheckIn(undefined, { remote, lateMinutes: late });
  const where = location(t, r, kind === "remote" || kind === "onDuty" ? "ELSEWHERE" : "IN_OFFICE", kind);
  const checkIn = at(inMin);
  const lunch = breaks[0];
  const idle: IdleOut = open || isToday || !t.idle || e.idleExempt || kind === "forgot" || kind === "offDay"
    ? { idle: [], alerts: [] }
    : buildIdle(i, r, id, { inMin, outMin, lunch, tea: breaks[1] });
  const idleMinutes = idle.idle.filter((p) => p.deducted).reduce((s, p) => s + p.minutes, 0);

  const record: Prisma.AttendanceRecordCreateManyInput = {
    ...base, checkIn, status: statusIn, lateMinutes: late || null, breakMinutes, idleMinutes,
    checkInLatitude: where?.lat ?? null, checkInLongitude: where?.lng ?? null, checkInLocationName: where?.name ?? null, checkInLocationType: where?.type ?? null,
    notes: kind === "onDuty" ? r.pick(DUTY_NOTES) : null,
  };
  if (open) {
    record.breakStartedAt = running ? at(running[0]) : null;
    if (t.idle && !e.idleExempt) record.lastBeatAt = new Date(i.now.getTime() - r.int(0, 4) * 60_000);
  } else {
    const checkOut = at(outMin);
    const worked = workedMinutes(checkIn, checkOut, breakMinutes + idleMinutes);
    const auto = kind === "forgot";
    Object.assign(record, {
      checkOut, hoursWorked: round2(worked / 60), autoClockedOut: auto, regularized: kind === "regularized",
      status: checkOutStatus({ current: statusIn, worked, minHours: t.settings.minHours, halfDayLeave: halfOff !== null }),
      earlyMinutes: (punctual ? earlyBy(outMin, exp, e.rule.earlyGraceMinutes, auto) : 0) || null,
      overBreakMinutes: (working ? overBreakBy(breakMinutes, exp) : 0) || null,
      checkOutLatitude: auto ? null : where?.lat ?? null, checkOutLongitude: auto ? null : where?.lng ?? null,
      checkOutLocationName: auto ? null : where?.name ?? null, checkOutLocationType: auto ? null : where?.type ?? null,
    });
  }
  const correction = open ? null : buildCorrection(i, kind, exp, { checkIn, checkOut: at(outMin), breakMinutes });
  return { kind, record, breaks: breakRows, correction, ...idle };
}

function location(t: TimeOrg, r: ReturnType<typeof rng>, type: LocationType, kind: Kind) {
  if (!t.office) return null;
  const jitter = (spread: number) => (r.next() - 0.5) * spread;
  if (type === "IN_OFFICE") {
    return { type, lat: t.office.latitude + jitter(0.002), lng: t.office.longitude + jitter(0.002), name: t.office.address };
  }
  const name = kind === "remote" ? "Working from home" : "Client site";
  return { type, lat: t.office.latitude + jitter(0.2), lng: t.office.longitude + jitter(0.2), name };
}
