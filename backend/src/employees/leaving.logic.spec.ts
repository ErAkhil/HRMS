import { lastDayOnDeactivation, reactivationClearsExit } from './leaving.logic';

const tomorrow = new Date('2026-12-24T00:00:00Z');

describe('lastDayOnDeactivation', () => {
  it('is today unless a day is already set', () => {
    expect(lastDayOnDeactivation(null, '2026-12-23')).toEqual({ endDate: new Date('2026-12-23') });
    expect(lastDayOnDeactivation(new Date('2027-01-31'), '2026-12-23')).toEqual({});
  });
});

describe('reactivationClearsExit', () => {
  it.each([
    ['nothing to clear', null, null, false],
    ['a passed exit', '2026-12-23', 'Resignation', true],
    ['an exit scheduled for later', '2026-12-31', 'Resignation', false],
    ['a day recorded by deactivating, already tomorrow for this server', '2026-12-24', null, true],
  ])('%s', (_name, endDate, exitReason, clears) => {
    expect(reactivationClearsExit({ endDate: endDate ? new Date(endDate) : null, exitReason }, tomorrow)).toBe(clears);
  });
});
