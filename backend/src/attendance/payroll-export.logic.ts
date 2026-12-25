import type { AttendanceStatus, HalfDayPeriod } from '@prisma/client';
import type { DayKey } from '../leave/leave-dates';

export type PayrollDay = {
  day: DayKey;
  status: AttendanceStatus;
  /** Worked minutes, or null when the day has no complete check-in/check-out. */
  worked: number | null;
  breakMinutes: number;
  /** Idle time answered as break/away/other, already taken out of worked. */
  idleMinutes: number;
  lateMinutes: number;
  earlyMinutes: number;
  overBreakMinutes: number;
  regularized: boolean;
  autoClockedOut: boolean;
};

export type PayrollLeave = { paid: number; unpaid: number; halfOff: HalfDayPeriod | null };

export type PayrollInput = {
  /** Working days the employee was employed for, up to the last day being counted. */
  workingDays: DayKey[];
  /** Attendance within the employment, any day of the month. */
  days: PayrollDay[];
  leave: Map<DayKey, PayrollLeave>;
  /** Expected minutes on a working day, given the half taken off (if any). */
  target: (halfOff: HalfDayPeriod | null) => number;
  compOffDays: number;
};

const WORKED: AttendanceStatus[] = ['PRESENT', 'LATE', 'REMOTE', 'ON_DUTY'];
const hours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

export function summarize(m: PayrollInput) {
  const working = new Set(m.workingDays);
  let paid = 0, unpaid = 0, expected = 0, overtime = 0;
  for (const day of m.workingDays) {
    const l = m.leave.get(day);
    paid += l?.paid ?? 0;
    unpaid += l?.unpaid ?? 0;
    const off = (l?.paid ?? 0) + (l?.unpaid ?? 0);
    if (off < 1) expected += m.target(l?.halfOff ?? null);
  }
  const count = (pick: (d: PayrollDay) => boolean) => m.days.filter(pick).length;
  const sum = (pick: (d: PayrollDay) => number) => m.days.reduce((n, d) => n + pick(d), 0);
  for (const d of m.days) {
    if (d.worked === null) continue;
    // Time on a weekend or holiday is all overtime.
    const target = working.has(d.day) ? m.target(m.leave.get(d.day)?.halfOff ?? null) : 0;
    overtime += Math.max(0, d.worked - target);
  }
  return {
    workingDays: m.workingDays.length,
    // Present days sit beside working days; work on a weekend or holiday is reported on its own (and as overtime).
    presentDays: count((d) => working.has(d.day) && WORKED.includes(d.status)) + count((d) => working.has(d.day) && d.status === 'HALF_DAY') * 0.5,
    offDaysWorked: count((d) => !working.has(d.day) && WORKED.includes(d.status)) + count((d) => !working.has(d.day) && d.status === 'HALF_DAY') * 0.5,
    paidLeaveDays: paid,
    unpaidLeaveDays: unpaid,
    absentDays: count((d) => d.status === 'ABSENT' && working.has(d.day)),
    onDutyDays: count((d) => d.status === 'ON_DUTY'),
    halfDays: count((d) => working.has(d.day) && d.status === 'HALF_DAY'),
    lateDays: count((d) => d.lateMinutes > 0),
    lateMinutes: sum((d) => d.lateMinutes),
    earlyDays: count((d) => d.earlyMinutes > 0),
    earlyMinutes: sum((d) => d.earlyMinutes),
    overBreakDays: count((d) => d.overBreakMinutes > 0),
    overBreakMinutes: sum((d) => d.overBreakMinutes),
    breakHours: hours(sum((d) => d.breakMinutes)),
    idleHours: hours(sum((d) => d.idleMinutes)),
    workedHours: hours(sum((d) => d.worked ?? 0)),
    expectedHours: hours(expected),
    overtimeHours: hours(overtime),
    compOffDays: m.compOffDays,
    regularizedDays: count((d) => d.regularized),
    autoClockOuts: count((d) => d.autoClockedOut),
  };
}

export type PayrollSummary = ReturnType<typeof summarize>;

export const PAYROLL_COLUMNS: [keyof PayrollSummary, string][] = [
  ['workingDays', 'Working days'],
  ['presentDays', 'Present days'],
  ['offDaysWorked', 'Weekend/holiday days worked'],
  ['paidLeaveDays', 'Paid leave days'],
  ['unpaidLeaveDays', 'Unpaid leave days'],
  ['absentDays', 'Absent days'],
  ['onDutyDays', 'On duty days'],
  ['halfDays', 'Half days'],
  ['lateDays', 'Late days'],
  ['lateMinutes', 'Late minutes'],
  ['earlyDays', 'Early leave days'],
  ['earlyMinutes', 'Early leave minutes'],
  ['overBreakDays', 'Over-break days'],
  ['overBreakMinutes', 'Over-break minutes'],
  ['breakHours', 'Break hours'],
  ['idleHours', 'Idle deducted hours'],
  ['workedHours', 'Worked hours'],
  ['expectedHours', 'Expected hours'],
  ['overtimeHours', 'Overtime hours'],
  ['compOffDays', 'Comp-off earned (days)'],
  ['regularizedDays', 'Regularized days'],
  ['autoClockOuts', 'Auto clock-outs'],
];

/** One CSV cell. Text that a spreadsheet would run as a formula is prefixed with ' so it stays text. */
export function csvCell(value: string | number | null | undefined) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  const safe = /^[\s]*[=+\-@]|^[\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const csvLine = (cells: (string | number | null | undefined)[]) => cells.map(csvCell).join(',');
