import type { UserRole } from '@prisma/client';
import { addDays, isDayKey, type DayKey } from '../leave/leave-dates';

export const EARLIEST_START = '1950-01-01';
/** How far ahead a start date may be: offers go out months ahead, not years. */
export const START_DAYS_AHEAD = 2 * 366;

/** Why a start date is refused, or null. `today` is the company's day. */
export function startDateRefusal(value: string, today: DayKey): string | null {
  if (!isDayKey(value)) return 'Start date must be a real date written YYYY-MM-DD';
  if (value < EARLIEST_START) return `Start date cannot be before ${EARLIEST_START}`;
  const latest = addDays(today, START_DAYS_AHEAD);
  if (value > latest) return `Start date cannot be later than ${latest}`;
  return null;
}

type Caller = { employeeId: string | null; role: UserRole };
type Target = { id: string; managerId: string | null; salary: number; role: UserRole };

const cents = (n: number) => Math.round(n * 100);

/**
 * Why a profile edit is refused, or null. Nobody changes their own pay or manager, and only a super admin edits a
 * super admin, the same rule as deactivating or resetting one. The one exception is pay when the caller is the
 * company's only active HR admin or super admin (`soleAdmin`): nobody else could set it.
 */
export function editRefusal(target: Target, caller: Caller, change: { salary: number; managerId?: string | null }, soleAdmin = false): string | null {
  if (target.role === 'SUPER_ADMIN' && caller.role !== 'SUPER_ADMIN') return "Only a super admin can edit a super admin's record";
  if (target.id !== caller.employeeId) return null;
  if (change.managerId !== undefined && change.managerId !== target.managerId) return 'You cannot change your own manager';
  if (cents(change.salary) !== cents(target.salary) && !soleAdmin) {
    return 'You cannot change your own salary. Another HR admin or super admin of the company has to set it.';
  }
  return null;
}

/** The same rule for giving many people a manager at once. */
export function managerAssignRefusal(people: { id: string; role: UserRole }[], caller: Caller): string | null {
  if (caller.employeeId && people.some((p) => p.id === caller.employeeId)) return 'You cannot change your own manager';
  if (caller.role !== 'SUPER_ADMIN' && people.some((p) => p.role === 'SUPER_ADMIN')) return "Only a super admin can change a super admin's manager";
  return null;
}

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The audit text for a salary change, or null when it stayed the same. `from` is the day it takes effect, when not today. */
export function salaryChangeDetails(before: number, after: number, from?: string): string | null {
  if (cents(before) === cents(after)) return null;
  return `Annual salary ${money(before)} → ${money(after)}${from ? ` from ${from}` : ''}`;
}
