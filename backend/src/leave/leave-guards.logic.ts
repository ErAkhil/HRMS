import type { LeaveType } from '@prisma/client';
import type { DayKey } from './leave-dates';
import { isRemote } from './leave-policy.defaults';

/** Why a request falls outside the person's employment, or null. `startDay`/`lastDay` are org-local days. */
export function employmentProblem(start: DayKey, end: DayKey, startDay: DayKey, lastDay: DayKey | null): string | null {
  if (start < startDay) return `Leave can't start before your start date (${startDay})`;
  if (lastDay && end > lastDay) return `Leave can't go past your last working day (${lastDay})`;
  return null;
}

/**
 * Full-day time off can't cover a day the person clocked in: the day would count as worked and as paid leave.
 * Work from home and a half day still expect a clock-in.
 */
export const blocksWorkedDays = (type: LeaveType, halfDay: boolean) => !isRemote(type) && !halfDay;

export function workedDayMessage(day: DayKey, self: boolean) {
  return self
    ? `You clocked in on ${day}. Ask for an attendance correction first.`
    : `This employee clocked in on ${day}. They need an attendance correction first, or reject this request.`;
}
