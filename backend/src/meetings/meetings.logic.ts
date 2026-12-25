import type { Prisma } from '@prisma/client';
import { parseHHMM, zonedInstant } from '../attendance/attendance-time';
import { addDays, isDayKey, todayIn } from '../leave/leave-dates';

export const MEETING_TABS = ['upcoming', 'live', 'past'] as const;
export type MeetingTab = (typeof MEETING_TABS)[number];

/** Longest meeting allowed, in minutes. It also bounds how far back the live tab looks, whatever older rows say. */
export const MAX_MEETING_MINS = 1440;

/** The instant of a date and time typed by someone in the company, or null when either is not valid. */
export function meetingStart(date: string, time: string, timeZone: string): Date | null {
  const minutes = parseHHMM(time);
  return isDayKey(date) && minutes !== null ? zonedInstant(date, minutes, timeZone) : null;
}

export function dayWindow(timeZone: string, now = new Date()) {
  const today = todayIn(timeZone, now);
  return { gte: zonedInstant(today, 0, timeZone), lt: zonedInstant(addDays(today, 1), 0, timeZone) };
}

type Timed = { scheduledAt: Date; durationMins: number };

// Older rows may be longer than the limit; they count as ending at it, so the tabs and these flags always agree.
const endMs = (m: Timed) => m.scheduledAt.getTime() + Math.min(m.durationMins, MAX_MEETING_MINS) * 60_000;

export const isPast = (m: Timed, now: Date) => now.getTime() >= endMs(m);
export const isLive = (m: Timed, now: Date) => now >= m.scheduledAt && !isPast(m, now);

/** A meeting that started before this is over. */
export function earliestLiveStart(longestMins: number, now: Date) {
  return new Date(now.getTime() - Math.min(longestMins, MAX_MEETING_MINS) * 60_000);
}

/** The end time isn't a column, so the running meetings are found first and passed in by id. */
export function tabFilter(tab: MeetingTab, now: Date, liveIds: string[]): Prisma.MeetingWhereInput {
  if (tab === 'upcoming') return { scheduledAt: { gt: now } };
  if (tab === 'live') return { id: { in: liveIds } };
  return { scheduledAt: { lte: now }, id: { notIn: liveIds } };
}

export function tabOrder(tab: MeetingTab): Prisma.MeetingOrderByWithRelationInput[] {
  const direction = tab === 'past' ? 'desc' : 'asc';
  return [{ scheduledAt: direction }, { id: direction }];
}

/** Minutes of slack for a meeting booked "now": the form only has whole minutes. */
export const START_GRACE_MINS = 5;

export const startsInPast = (start: Date, now: Date) => start.getTime() < now.getTime() - START_GRACE_MINS * 60_000;

export const clashes = (a: Timed, b: Timed) => a.scheduledAt.getTime() < endMs(b) && b.scheduledAt.getTime() < endMs(a);

/** Only web addresses: the app opens this link in the viewer's browser. */
export function isWebLink(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}
