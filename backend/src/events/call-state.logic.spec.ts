import { MAX_CALL_SECONDS, callSeconds, endedStatus, staleCallUpdates } from './call-state.logic';

const now = new Date('2026-12-25T10:00:00Z');

describe('callSeconds', () => {
  it('counts from the answer, in whole seconds', () => {
    expect(callSeconds(new Date(now.getTime() - 90_500), now)).toBe(90);
    expect(callSeconds(null, now)).toBe(0);
  });

  it('never goes below 0 or above the longest call', () => {
    expect(callSeconds(new Date(now.getTime() + 5_000), now)).toBe(0);
    expect(callSeconds(new Date(0), now)).toBe(MAX_CALL_SECONDS);
  });
});

it('ends an answered call as completed and a ringing one as missed', () => {
  expect(endedStatus('ACCEPTED')).toBe('COMPLETED');
  expect(endedStatus('RINGING')).toBe('MISSED');
  expect(endedStatus('INITIATED')).toBe('MISSED');
});

describe('staleCallUpdates', () => {
  it('misses ringing calls past the ring window and completes answered ones at the longest length', () => {
    const [ringing, answered] = staleCallUpdates(now);
    expect(ringing).toEqual({ where: { status: { in: ['INITIATED', 'RINGING'] }, createdAt: { lt: new Date('2026-12-25T09:58:00Z') } }, data: { status: 'MISSED', endedAt: now } });
    expect(answered.where.OR).toEqual([{ startedAt: { lt: new Date('2026-12-24T22:00:00Z') } }, { startedAt: null, createdAt: { lt: new Date('2026-12-24T22:00:00Z') } }]);
    expect(answered.data).toEqual({ status: 'COMPLETED', endedAt: now, durationSeconds: MAX_CALL_SECONDS });
  });
});
