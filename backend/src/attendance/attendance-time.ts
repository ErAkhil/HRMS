import { todayIn, toDate, type DayKey } from '../leave/leave-dates';

// Wall-clock times ("HH:MM") are in the org's time zone; instants are stored in UTC.

export function parseHHMM(value: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export const MINUTES_IN_DAY = 24 * 60;

/** Minutes past 24:00 read as the next day's clock time. */
export function formatHHMM(minutes: number) {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// Kept for reuse: building a formatter costs far more than using one.
const clockFormats = new Map<string, Intl.DateTimeFormat>();

function clockFormat(timeZone: string) {
  let format = clockFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    clockFormats.set(timeZone, format);
  }
  return format;
}

function wallClock(instant: Date, timeZone: string) {
  const parts = clockFormat(timeZone).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}

function offsetMs(instant: Date, timeZone: string) {
  const w = wallClock(instant, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The UTC instant of `minutes` past midnight on `day` in `timeZone`. */
export function zonedInstant(day: DayKey, minutes: number, timeZone: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  const naive = Date.UTC(y, m - 1, d, 0, minutes);
  // Second pass corrects for a DST change between the guess and the answer.
  let t = naive - offsetMs(new Date(naive), timeZone);
  t = naive - offsetMs(new Date(t), timeZone);
  return new Date(t);
}

export function minutesOfDay(instant: Date, timeZone: string) {
  const w = wallClock(instant, timeZone);
  return w.hour * 60 + w.minute;
}

/** Wall-clock minutes from the start of `day`, so 06:00 the next morning is 1800. */
export function minutesFrom(day: DayKey, instant: Date, timeZone: string) {
  const days = Math.round((toDate(todayIn(timeZone, instant)).getTime() - toDate(day).getTime()) / (MINUTES_IN_DAY * 60_000));
  return days * MINUTES_IN_DAY + minutesOfDay(instant, timeZone);
}

/** A shift's start and end in minutes from the start of its day; an end earlier than the start is on the next day. */
export function shiftBounds(rule: { startTime: string; endTime: string }) {
  const start = parseHHMM(rule.startTime) ?? 540;
  const end = parseHHMM(rule.endTime) ?? 1080;
  return { start, end: end < start ? end + MINUTES_IN_DAY : end };
}

export const DAY_END_MINUTES = 23 * 60 + 59;
