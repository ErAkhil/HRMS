import type { AttendanceStatus, HalfDayPeriod } from '@prisma/client';
import { shiftBounds } from './attendance-time';

export type ScheduleRule = {
  name: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  lateGraceMinutes: number;
  earlyGraceMinutes: number;
};

/** Used when an org has not set up any schedule; matches the app's earlier fixed 9–6 day. */
export const DEFAULT_SCHEDULE: ScheduleRule = {
  name: 'Standard (9 AM – 6 PM)',
  startTime: '09:00',
  endTime: '18:00',
  breakMinutes: 60,
  lateGraceMinutes: 15,
  earlyGraceMinutes: 15,
};

/** Minutes from the start of the shift's day in the org's time zone; 1440 and later is the next day. */
export type ExpectedDay = { start: number; end: number; breakAllowance: number; target: number };

/** halfOff is the half of the day taken as leave: the other half is expected, with no break allowance. */
export function expectedDay(rule: ScheduleRule, halfOff: HalfDayPeriod | null): ExpectedDay {
  const { start, end } = shiftBounds(rule);
  const target = Math.max(0, end - start - rule.breakMinutes);
  if (!halfOff) return { start, end, breakAllowance: rule.breakMinutes, target };
  const mid = start + Math.round((end - start) / 2);
  const half = Math.round(target / 2);
  return halfOff === 'FIRST'
    ? { start: mid, end, breakAllowance: 0, target: half }
    : { start, end: mid, breakAllowance: 0, target: half };
}

/** The whole lateness once past grace (not just the excess), so 20 min late with 15 grace reads as 20. */
export function lateBy(checkInMinute: number, day: ExpectedDay, graceMinutes: number) {
  const late = checkInMinute - day.start;
  return late > graceMinutes ? late : 0;
}

/** An automatic clock-out is never "leaving early": the person simply forgot. */
export function earlyBy(checkOutMinute: number, day: ExpectedDay, graceMinutes: number, autoClosed: boolean) {
  if (autoClosed) return 0;
  const early = day.end - checkOutMinute;
  return early > graceMinutes ? early : 0;
}

export function overBreakBy(breakMinutes: number, day: ExpectedDay) {
  return Math.max(0, breakMinutes - day.breakAllowance);
}

export function workedMinutes(checkIn: Date, checkOut: Date, breakMinutes: number) {
  return Math.max(0, Math.round((checkOut.getTime() - checkIn.getTime()) / 60_000) - breakMinutes);
}

export function checkInStatus(opts: { remote: boolean; lateMinutes: number }): AttendanceStatus {
  if (opts.remote) return 'REMOTE';
  return opts.lateMinutes > 0 ? 'LATE' : 'PRESENT';
}

/** Why a day's existing record rules out clocking in, or null. A status set without a check-in blocks it only for leave. */
export function checkInProblem(existing: { status: AttendanceStatus; checkIn: Date | null } | null): string | null {
  if (existing?.status === 'ON_LEAVE') return 'You are on approved leave today';
  return existing?.checkIn ? 'Already checked in today' : null;
}

/**
 * Off-site duty has no set hours, and a half day set by hand doesn't say which half,
 * so neither can be judged late or early.
 */
export function hasPunctuality(status: AttendanceStatus | undefined, halfOff: HalfDayPeriod | null) {
  return status !== 'ON_DUTY' && (status !== 'HALF_DAY' || halfOff !== null);
}

/** On Duty, a half day and remote work set by a manager survive clocking in; an absence or plain presence doesn't. */
export function statusAfterCheckIn(existing: AttendanceStatus | undefined, opts: { remote: boolean; lateMinutes: number }): AttendanceStatus {
  if (existing === 'ON_DUTY' || existing === 'HALF_DAY') return existing;
  return checkInStatus({ ...opts, remote: opts.remote || existing === 'REMOTE' });
}

export function checkOutStatus(opts: { current: AttendanceStatus; worked: number; minHours: number; halfDayLeave: boolean }): AttendanceStatus {
  const { current } = opts;
  if (current === 'ON_LEAVE' || current === 'ON_DUTY' || current === 'ABSENT') return current;
  if (opts.halfDayLeave) return 'HALF_DAY';
  if (['PRESENT', 'LATE', 'REMOTE'].includes(current) && opts.worked < opts.minHours * 60) return 'HALF_DAY';
  return current;
}

/** Comp-off earned for a day worked when not scheduled to (weekly off or a holiday). */
export function compOffDaysFor(worked: number, fullDayMinutes: number, halfDayMinutes: number): 0 | 0.5 | 1 {
  if (fullDayMinutes > 0 && worked >= fullDayMinutes) return 1;
  if (halfDayMinutes > 0 && worked >= halfDayMinutes) return 0.5;
  return 0;
}

export type DayLeave = { approvedFull: boolean; pendingFull: boolean; half: boolean };

/** Someone's leave on one day. Two different halves add up to the whole day, held while either is undecided. */
export function dayLeaveOf(rows: { approved: boolean; halfDay: boolean; halfDayPeriod: HalfDayPeriod | null }[]): DayLeave {
  const full = rows.filter((r) => !r.halfDay);
  const halves = rows.filter((r) => r.halfDay);
  const wholeDay = (half: typeof rows) => new Set(half.map((r) => r.halfDayPeriod)).size === 2;
  return {
    approvedFull: full.some((r) => r.approved) || wholeDay(halves.filter((r) => r.approved)),
    pendingFull: full.some((r) => !r.approved) || wholeDay(halves),
    half: halves.length > 0,
  };
}

/**
 * What the day-end job records for someone with no attendance on a working day.
 * Pending full-day leave holds the decision until it is approved or rejected.
 */
export function noShowOutcome(leave: DayLeave | undefined): 'ON_LEAVE' | 'ABSENT' | null {
  if (leave?.approvedFull) return 'ON_LEAVE';
  if (leave?.pendingFull) return null;
  return 'ABSENT';
}
