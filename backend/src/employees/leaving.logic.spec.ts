import { lastDayOnDeactivation, reactivationClearsExit } from './leaving.logic';

describe('lastDayOnDeactivation', () => {
  it('is today when no day is set', () => {
    expect(lastDayOnDeactivation(null, '2026-12-23')).toEqual({ endDate: new Date('2026-12-23') });
  });

  it('brings a later scheduled exit forward to today, so payroll stops today', () => {
    expect(lastDayOnDeactivation(new Date('2027-01-31'), '2026-12-23')).toEqual({ endDate: new Date('2026-12-23') });
  });

  it('keeps a day that is today or already passed', () => {
    expect(lastDayOnDeactivation(new Date('2026-12-23'), '2026-12-23')).toEqual({});
    expect(lastDayOnDeactivation(new Date('2026-12-01'), '2026-12-23')).toEqual({});
  });
});

describe('reactivationClearsExit', () => {
  it.each([
    ['nothing to clear', null, null, false],
    ['a passed exit', '2026-12-23', 'Resignation', true],
    ['an exit scheduled for later', '2026-12-31', 'Resignation', true],
    ['a day recorded by deactivating', '2026-12-24', null, true],
  ])('%s', (_name, endDate, exitReason, clears) => {
    expect(reactivationClearsExit({ endDate: endDate ? new Date(endDate) : null, exitReason })).toBe(clears);
  });
});
