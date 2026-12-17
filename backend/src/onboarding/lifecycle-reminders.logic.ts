import { addDays, type DayKey } from '../leave/leave-dates';

export type OnboardingTask = { title: string; done: boolean };
export type OnboardingCandidate = { startDate: DayKey | null; dueDate: DayKey | null; tasks: OnboardingTask[] };
export type OnboardingReminder = 'starts_tomorrow' | 'overdue' | 'incomplete';
export type OffboardingReminder = 'last_day_in_7' | 'last_day_tomorrow';

/** Repeats are weekly so an unattended checklist nags without flooding inboxes. */
const REPEAT_DAYS = 7;
/** Without a due date, a checklist still open this long after the start date gets a reminder. */
const INCOMPLETE_AFTER_DAYS = 7;

const daysBetween = (from: DayKey, to: DayKey) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Reads the stored JSON checklist; entries may use either `title` or `label`. */
export function parseTasks(raw: unknown): OnboardingTask[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((t: unknown) => {
    if (!t || typeof t !== 'object') return [];
    const o = t as Record<string, unknown>;
    const title = typeof o.title === 'string' ? o.title : typeof o.label === 'string' ? o.label : null;
    return title ? [{ title, done: o.done === true }] : [];
  });
}

/** Which onboarding reminder (if any) is due today. */
export function onboardingReminder(c: OnboardingCandidate, today: DayKey): OnboardingReminder | null {
  const open = c.tasks.some((t) => !t.done);
  if (c.startDate === addDays(today, 1)) return 'starts_tomorrow';
  if (!open) return null;
  if (c.dueDate) {
    const late = daysBetween(c.dueDate, today);
    return late >= 1 && (late - 1) % REPEAT_DAYS === 0 ? 'overdue' : null;
  }
  if (c.startDate) {
    const since = daysBetween(c.startDate, today);
    return since >= INCOMPLETE_AFTER_DAYS && (since - INCOMPLETE_AFTER_DAYS) % REPEAT_DAYS === 0 ? 'incomplete' : null;
  }
  return null;
}

/** Heads-up a week before and the day before someone's last working day. */
export function offboardingReminder(lastDay: DayKey, today: DayKey): OffboardingReminder | null {
  const left = daysBetween(today, lastDay);
  if (left === 7) return 'last_day_in_7';
  if (left === 1) return 'last_day_tomorrow';
  return null;
}

/** The manager is the addressee when there is one; HR is copied (or addressed when there's no manager). */
export function recipients(managerEmail: string | null, hrEmails: string[]) {
  const hr = [...new Set(hrEmails.map((e) => e.toLowerCase()))].filter((e) => e !== managerEmail?.toLowerCase());
  if (managerEmail) return { to: [managerEmail.toLowerCase()], cc: hr };
  return hr.length ? { to: hr, cc: [] } : null;
}
