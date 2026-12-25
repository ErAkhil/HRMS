import type { Prisma } from '@prisma/client';
import { addDays, type DayKey } from '../leave/leave-dates';

/** How far back an expense may be dated. */
export const OLDEST_CLAIM_DAYS = 365;

/** A second identical claim within this window is taken for a double submit. */
export const DUPLICATE_WINDOW_MS = 2 * 60_000;

/**
 * Why an expense date can't be claimed, or null. Days are the company's calendar days: an expense from today is
 * fine at any hour, one from the future never is, and nothing older than a year or before the person started.
 */
export function claimDateProblem(date: DayKey, today: DayKey, startDate: DayKey | null): string | null {
  if (date > today) return 'Expense date cannot be in the future';
  if (date < addDays(today, -OLDEST_CLAIM_DAYS)) return 'Expense date cannot be more than a year ago';
  if (startDate && date < startDate) return 'Expense date cannot be before your start date';
  return null;
}

/**
 * A pending claim from someone who has left: nobody may approve it, and it stays out of approvers' lists and
 * totals. Their decided claims stay visible as history.
 */
export const LEAVER_PENDING: Prisma.ClaimWhereInput = { status: 'PENDING', employee: { isActive: false } };
