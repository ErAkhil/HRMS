import { IDLE_CALL_MS, needsPresence, sweepCandidates, sweepOutcome } from './call-sweep.logic';
import { MAX_CALL_SECONDS } from './call-state.logic';

const now = new Date('2026-12-25T10:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);

describe('sweepCandidates', () => {
  it('picks ringing calls past the ring window and answered calls past the idle time', () => {
    expect(sweepCandidates(now)).toEqual({
      OR: [
        { status: { in: ['INITIATED', 'RINGING'] }, createdAt: { lt: new Date('2026-12-25T09:58:00Z') } },
        { status: 'ACCEPTED', OR: [{ startedAt: { lt: new Date('2026-12-25T09:57:00Z') } }, { startedAt: null, createdAt: { lt: new Date('2026-12-25T09:57:00Z') } }] },
      ],
    });
  });
});

describe('sweepOutcome', () => {
  it('misses a call that rang past the window, whoever is connected', () => {
    expect(sweepOutcome({ status: 'RINGING', createdAt: ago(3 * 60_000), startedAt: null }, now, true)).toEqual({ status: 'MISSED', durationSeconds: 0 });
    expect(sweepOutcome({ status: 'INITIATED', createdAt: ago(3 * 60_000), startedAt: null }, now, false)).toEqual({ status: 'MISSED', durationSeconds: 0 });
  });

  it('leaves a call still inside the ring window', () => {
    expect(sweepOutcome({ status: 'RINGING', createdAt: ago(30_000), startedAt: null }, now, false)).toBeNull();
  });

  it('completes an answered call with nobody connected at its length so far', () => {
    const call = { status: 'ACCEPTED' as const, createdAt: ago(20 * 60_000), startedAt: ago(10 * 60_000) };
    expect(sweepOutcome(call, now, false)).toEqual({ status: 'COMPLETED', durationSeconds: 600 });
    expect(sweepOutcome(call, now, true)).toBeNull();
  });

  it('leaves an answered call younger than the idle time, even with nobody connected', () => {
    expect(sweepOutcome({ status: 'ACCEPTED', createdAt: ago(IDLE_CALL_MS), startedAt: ago(IDLE_CALL_MS - 1000) }, now, false)).toBeNull();
  });

  it('cuts any answered call at the cap, even with people connected', () => {
    const call = { status: 'ACCEPTED' as const, createdAt: ago(13 * 3600_000), startedAt: ago(12 * 3600_000 + 1) };
    expect(sweepOutcome(call, now, true)).toEqual({ status: 'COMPLETED', durationSeconds: MAX_CALL_SECONDS });
  });

  it('never touches an ended call', () => {
    expect(sweepOutcome({ status: 'COMPLETED', createdAt: ago(13 * 3600_000), startedAt: ago(13 * 3600_000) }, now, false)).toBeNull();
    expect(sweepOutcome({ status: 'MISSED', createdAt: ago(3 * 60_000), startedAt: null }, now, false)).toBeNull();
  });
});

describe('needsPresence', () => {
  it('asks who is connected only for answered calls between idle time and the cap', () => {
    expect(needsPresence({ status: 'ACCEPTED', createdAt: ago(0), startedAt: ago(5 * 60_000) }, now)).toBe(true);
    expect(needsPresence({ status: 'ACCEPTED', createdAt: ago(0), startedAt: ago(60_000) }, now)).toBe(false);
    expect(needsPresence({ status: 'ACCEPTED', createdAt: ago(0), startedAt: ago(13 * 3600_000) }, now)).toBe(false);
    expect(needsPresence({ status: 'RINGING', createdAt: ago(5 * 60_000), startedAt: null }, now)).toBe(false);
  });
});
