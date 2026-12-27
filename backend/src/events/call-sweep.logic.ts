import type { CallStatus, Prisma } from '@prisma/client';
import { MAX_CALL_SECONDS, RING_WINDOW_MS, RINGING, callSeconds } from './call-state.logic';

/** An answered call with nobody on it this long has ended; a dropped browser that comes back is in again within seconds. */
export const IDLE_CALL_MS = 3 * 60_000;
/** Calls closed in one run; the oldest go first and the rest wait for the next run. */
export const SWEEP_BATCH = 200;

export type SweepCall = { status: CallStatus; createdAt: Date; startedAt: Date | null };
export type SweepOutcome = { status: CallStatus; durationSeconds: number };

const answeredAt = (call: SweepCall) => call.startedAt ?? call.createdAt;

/** Open calls that may be stale: ringing past the ring window, or answered long enough to be idle or over the cap. */
export function sweepCandidates(now: Date): Prisma.VideoCallWhereInput {
  const ringCutoff = new Date(now.getTime() - RING_WINDOW_MS);
  const idleCutoff = new Date(now.getTime() - IDLE_CALL_MS);
  return {
    OR: [
      { status: { in: RINGING }, createdAt: { lt: ringCutoff } },
      { status: 'ACCEPTED', OR: [{ startedAt: { lt: idleCutoff } }, { startedAt: null, createdAt: { lt: idleCutoff } }] },
    ],
  };
}

/** Whether ending this call depends on whether anyone is still connected (an answered call, under the cap, past idle). */
export function needsPresence(call: SweepCall, now: Date) {
  if (call.status !== 'ACCEPTED') return false;
  const age = now.getTime() - answeredAt(call).getTime();
  return age >= IDLE_CALL_MS && age < MAX_CALL_SECONDS * 1000;
}

/**
 * How a call nobody hung up ends, or null when it is still live. Ringing past the window is missed; answered is
 * completed at the cap once over it, or at its length so far when none of its people is connected.
 */
export function sweepOutcome(call: SweepCall, now: Date, anyoneConnected: boolean): SweepOutcome | null {
  const age = now.getTime() - answeredAt(call).getTime();
  if (RINGING.includes(call.status)) {
    return now.getTime() - call.createdAt.getTime() > RING_WINDOW_MS ? { status: 'MISSED', durationSeconds: 0 } : null;
  }
  if (call.status !== 'ACCEPTED') return null;
  if (age >= MAX_CALL_SECONDS * 1000) return { status: 'COMPLETED', durationSeconds: MAX_CALL_SECONDS };
  if (age >= IDLE_CALL_MS && !anyoneConnected) return { status: 'COMPLETED', durationSeconds: callSeconds(call.startedAt, now) };
  return null;
}
