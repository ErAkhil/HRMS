import { todayIn } from '../leave/leave-dates';
import { exitIsDue } from './offboarding.logic';

describe('exitIsDue', () => {
  it('is due only once the last day is over', () => {
    expect(exitIsDue(new Date('2026-12-24'), '2026-12-25')).toBe(true);
    expect(exitIsDue(new Date('2026-12-25'), '2026-12-25')).toBe(false);
  });

  it("decides by the company's day, not the server's", () => {
    // 00:15 on 25 Dec in India is still the morning of 24 Dec in Los Angeles: a last day of 24 Dec is not over there.
    const now = new Date('2026-12-24T18:45:00Z');
    expect(exitIsDue(new Date('2026-12-24'), todayIn('Asia/Kolkata', now))).toBe(true);
    expect(exitIsDue(new Date('2026-12-24'), todayIn('America/Los_Angeles', now))).toBe(false);
  });
});
