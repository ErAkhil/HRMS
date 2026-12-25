import { blocksWorkedDays, employmentProblem, workedDayMessage } from './leave-guards.logic';

describe('leave within employment', () => {
  it('refuses leave starting before the start date', () => {
    expect(employmentProblem('2026-11-05', '2026-11-06', '2026-12-15', null)).toBe("Leave can't start before your start date (2026-12-15)");
  });
  it('refuses leave past the last working day', () => {
    expect(employmentProblem('2026-12-30', '2027-01-02', '2026-01-01', '2026-12-31')).toMatch(/last working day \(2026-12-31\)/);
  });
  it('allows leave inside the employment', () => {
    expect(employmentProblem('2026-12-15', '2026-12-31', '2026-12-15', '2026-12-31')).toBeNull();
  });
});

describe('leave on worked days', () => {
  it('applies to full-day time off only', () => {
    expect(blocksWorkedDays('ANNUAL', false)).toBe(true);
    expect(blocksWorkedDays('SICK', true)).toBe(false);
    expect(blocksWorkedDays('WORK_FROM_HOME', false)).toBe(false);
  });
  it('says what to do', () => {
    expect(workedDayMessage('2026-12-24', true)).toBe('You clocked in on 2026-12-24. Ask for an attendance correction first.');
    expect(workedDayMessage('2026-12-24', false)).toMatch(/This employee clocked in on 2026-12-24/);
  });
});
