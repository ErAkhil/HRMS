import type { CallStatus } from '@prisma/client';

/** A call that is still ringing can be answered or declined; nothing else can. */
export const RINGING: CallStatus[] = ['INITIATED', 'RINGING'];
/** A call that has not ended yet. */
export const OPEN: CallStatus[] = ['INITIATED', 'RINGING', 'ACCEPTED'];

/** Longer than either side rings (45 s) with room for a slow network; older ringing calls can't be answered. */
export const RING_WINDOW_MS = 2 * 60_000;
/** The longest call that is recorded; a call left open by two crashed browsers is cut here. */
export const MAX_CALL_SECONDS = 12 * 60 * 60;

/** Whole seconds between the answer and now, from 0 to MAX_CALL_SECONDS, whatever the clocks say. */
export function callSeconds(startedAt: Date | null, now: Date) {
  if (!startedAt) return 0;
  const seconds = Math.floor((now.getTime() - startedAt.getTime()) / 1000);
  return Math.min(Math.max(seconds, 0), MAX_CALL_SECONDS);
}

/** How an open call ends: completed once answered, missed otherwise. */
export const endedStatus = (status: CallStatus): CallStatus => (status === 'ACCEPTED' ? 'COMPLETED' : 'MISSED');

/**
 * Calls nobody ended (closed tab, crashed browser): ringing past the ring window becomes missed, answered past the
 * longest call becomes completed at that length. Applied to the calls in question before they are read or replaced.
 */
export function staleCallUpdates(now: Date) {
  const ringCutoff = new Date(now.getTime() - RING_WINDOW_MS);
  const callCutoff = new Date(now.getTime() - MAX_CALL_SECONDS * 1000);
  return [
    { where: { status: { in: RINGING }, createdAt: { lt: ringCutoff } }, data: { status: 'MISSED' as CallStatus, endedAt: now } },
    {
      where: { status: 'ACCEPTED' as CallStatus, OR: [{ startedAt: { lt: callCutoff } }, { startedAt: null, createdAt: { lt: callCutoff } }] },
      data: { status: 'COMPLETED' as CallStatus, endedAt: now, durationSeconds: MAX_CALL_SECONDS },
    },
  ];
}
