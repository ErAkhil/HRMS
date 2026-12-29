import { fyMonthIndex, fyOf, fyRange, monthsLeftInFy, remainingMonths } from './fy.logic';

describe('financial year helpers', () => {
  it('names a year by its starting calendar year', () => {
    expect(fyOf('2027-01-15')).toBe(2026);
    expect(fyOf('2026-04-01')).toBe(2026);
    expect(fyOf('2026-03-31')).toBe(2025);
    expect(fyRange(2026)).toEqual({ first: '2026-04-01', last: '2027-03-31' });
    expect([4, 3, 12].map(fyMonthIndex)).toEqual([0, 11, 8]);
  });

  it('counts the months left including this one', () => {
    expect(monthsLeftInFy(2026, 4)).toBe(12);
    expect(monthsLeftInFy(2026, 12)).toBe(4);
    expect(monthsLeftInFy(2027, 3)).toBe(1);
  });

  it('stops at a leaving date in this year', () => {
    // Paying April with a June leaving date: April, May, June.
    expect(monthsLeftInFy(2026, 4, '2026-06-15')).toBe(3);
    expect(monthsLeftInFy(2026, 12, '2027-05-01')).toBe(4);
    expect(monthsLeftInFy(2026, 8, '2026-05-31')).toBe(1);
    expect(monthsLeftInFy(2026, 8, null)).toBe(8);
  });

  it('lists the months after this one', () => {
    expect(remainingMonths(2026, 12)).toEqual([{ year: 2027, month: 1 }, { year: 2027, month: 2 }, { year: 2027, month: 3 }]);
    expect(remainingMonths(2027, 3)).toEqual([]);
    expect(remainingMonths(2026, 4, '2026-05-10')).toEqual([{ year: 2026, month: 5 }]);
  });
});
