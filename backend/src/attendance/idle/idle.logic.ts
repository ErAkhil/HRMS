import type { IdleCategory } from '@prisma/client';

export type Span = { start: Date; end: Date };
export type Session = { checkIn: Date; checkOut: Date | null; breakStartedAt: Date | null };

/** A heartbeat gap longer than this means the portal was closed or the computer slept. */
export const MAX_BEAT_GAP_MS = 6 * 60_000;
/** Answers older than this are refused: memories fade and the day may already be settled. */
export const MAX_ANSWER_AGE_MS = 24 * 60 * 60_000;
export const FUTURE_SLACK_MS = 5_000;

const DEDUCTED: IdleCategory[] = ['BREAK', 'AWAY', 'OTHER'];
export const isDeducted = (c: IdleCategory) => DEDUCTED.includes(c);

export const minutesOf = (s: Span) => Math.floor((s.end.getTime() - s.start.getTime()) / 60_000);

/** Limits a span to the clocked-in part of a session, stopping where a running break began. */
export function clipToSession(span: Span, session: Session, now: Date): Span | null {
  let end = session.checkOut ?? now;
  if (!session.checkOut && session.breakStartedAt && session.breakStartedAt < end) end = session.breakStartedAt;
  const start = span.start > session.checkIn ? span.start : session.checkIn;
  const stop = span.end < end ? span.end : end;
  return start < stop ? { start, end: stop } : null;
}

/** What is left of `span` after removing `taken`; when that splits it, the longest piece. */
export function remainder(span: Span, taken: Span[]): Span | null {
  let pieces: Span[] = [span];
  for (const t of taken) {
    pieces = pieces.flatMap((p) => {
      if (t.end <= p.start || t.start >= p.end) return [p];
      const out: Span[] = [];
      if (t.start > p.start) out.push({ start: p.start, end: t.start });
      if (t.end < p.end) out.push({ start: t.end, end: p.end });
      return out;
    });
  }
  return pieces.sort((a, b) => b.end.getTime() - b.start.getTime() - (a.end.getTime() - a.start.getTime()))[0] ?? null;
}

export const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

export function totals(periods: { minutes: number; category: IdleCategory }[]) {
  let deductedMinutes = 0, workMinutes = 0, skippedMinutes = 0;
  for (const p of periods) {
    if (isDeducted(p.category)) deductedMinutes += p.minutes;
    else if (p.category === 'SKIPPED') skippedMinutes += p.minutes;
    else workMinutes += p.minutes;
  }
  return { deductedMinutes, workMinutes, skippedMinutes };
}

/** Settings rules; returns an error message or null. 0 turns tracking off. */
export function settingsProblem(idleMinutes: number, idleAlertMinutes: number): string | null {
  if (idleMinutes !== 0 && (idleMinutes < 5 || idleMinutes > 240)) return 'Idle time must be 0 (off) or 5 to 240 minutes';
  if (idleAlertMinutes < 10 || idleAlertMinutes > 480) return 'The alert threshold must be 10 to 480 minutes';
  if (idleMinutes > 0 && idleAlertMinutes < idleMinutes * 2) return 'The alert threshold must be at least twice the idle time';
  return null;
}

/** Validates an answer's span against now; returns an error message or null. */
export function answerProblem(span: Span, now: Date): string | null {
  if (Number.isNaN(span.start.getTime()) || Number.isNaN(span.end.getTime())) return 'Invalid times';
  if (span.start >= span.end) return 'The start must be before the end';
  if (span.end.getTime() > now.getTime() + FUTURE_SLACK_MS) return "That time hasn't happened yet";
  if (now.getTime() - span.start.getTime() > MAX_ANSWER_AGE_MS) return 'That is too long ago to answer';
  if (minutesOf(span) < 1) return 'Idle time must be at least a minute';
  return null;
}
