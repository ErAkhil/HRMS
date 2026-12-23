import { DAILY_KUDOS_LIMIT, companyDay, companyMonth, hasKudosLeft, isMonthKey, monthOf } from './kudos.logic';

describe('daily kudos limit', () => {
  it('allows the 10th kudos and refuses the 11th', () => {
    expect(DAILY_KUDOS_LIMIT).toBe(10);
    expect(hasKudosLeft(9)).toBe(true);
    expect(hasKudosLeft(10)).toBe(false);
    expect(hasKudosLeft(0)).toBe(true);
  });
});

describe('companyDay', () => {
  it('bounds today in the company time zone, not UTC', () => {
    // 20:00 UTC on the 23rd is already 01:30 on the 24th in India.
    const { start, end } = companyDay('Asia/Kolkata', new Date('2026-12-23T20:00:00Z'));
    expect(start.toISOString()).toBe('2026-12-23T18:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-24T18:30:00.000Z');
  });
});

describe('company month', () => {
  it('reads the current month in the company time zone', () => {
    expect(monthOf('Asia/Kolkata', new Date('2026-12-31T19:00:00Z'))).toBe('2027-01');
  });
  it('bounds a month, rolling the year over in December', () => {
    const { start, end } = companyMonth('2026-12', 'Asia/Kolkata');
    expect(start.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-31T18:30:00.000Z');
  });
  it('accepts only YYYY-MM', () => {
    expect(isMonthKey('2026-12')).toBe(true);
    expect(isMonthKey('2026-13')).toBe(false);
    expect(isMonthKey('2026-1')).toBe(false);
  });
});
