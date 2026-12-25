import { claimDateProblem } from './claims.logic';

describe('claimDateProblem', () => {
  it('takes today in the company’s calendar, never tomorrow', () => {
    expect(claimDateProblem('2026-12-25', '2026-12-25', null)).toBeNull();
    expect(claimDateProblem('2026-12-26', '2026-12-25', null)).toBe('Expense date cannot be in the future');
  });

  it('refuses anything older than a year or before the person started', () => {
    expect(claimDateProblem('2025-12-25', '2026-12-25', null)).toBeNull();
    expect(claimDateProblem('2025-12-24', '2026-12-25', null)).toMatch(/more than a year/);
    expect(claimDateProblem('1990-01-01', '2026-12-25', null)).toMatch(/more than a year/);
    expect(claimDateProblem('2026-11-30', '2026-12-25', '2026-12-01')).toMatch(/before your start date/);
    expect(claimDateProblem('2026-12-01', '2026-12-25', '2026-12-01')).toBeNull();
  });
});
