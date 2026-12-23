import { breakMinutesBetween, closedBreak } from './break-periods.logic';

const at = (hhmm: string) => new Date(`2026-12-23T${hhmm}:00Z`);

describe('break periods', () => {
  it('rounds minutes like the record total', () => {
    expect(breakMinutesBetween(at('10:00'), new Date(at('10:14').getTime() + 31_000))).toBe(15);
    expect(breakMinutesBetween(at('10:00'), new Date(at('10:14').getTime() + 29_000))).toBe(14);
  });

  it('never counts a negative break', () => {
    expect(breakMinutesBetween(at('10:30'), at('10:00'))).toBe(0);
  });

  it('builds the saved row for a finished break', () => {
    expect(closedBreak('r1', at('13:00'), at('13:30'))).toEqual({ recordId: 'r1', start: at('13:00'), end: at('13:30'), minutes: 30 });
  });

  it('skips a break that ends at or before its start', () => {
    expect(closedBreak('r1', at('13:00'), at('13:00'))).toBeNull();
    expect(closedBreak('r1', at('13:00'), at('12:59'))).toBeNull();
  });
});
