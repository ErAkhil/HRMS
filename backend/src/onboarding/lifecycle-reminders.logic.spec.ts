import { offboardingReminder, onboardingReminder, parseTasks, recipients } from './lifecycle-reminders.logic';

const open = [{ title: 'IT Setup', done: false }];
const done = [{ title: 'IT Setup', done: true }];

describe('onboarding reminders', () => {
  it('warns the day before someone starts, even with nothing open', () => {
    expect(onboardingReminder({ startDate: '2026-12-18', dueDate: null, tasks: done }, '2026-12-17')).toBe('starts_tomorrow');
  });

  it('reminds the day after the due date and weekly after that, only while tasks are open', () => {
    const c = { startDate: '2026-12-01', dueDate: '2026-12-10', tasks: open };
    expect(onboardingReminder(c, '2026-12-10')).toBeNull();
    expect(onboardingReminder(c, '2026-12-11')).toBe('overdue');
    expect(onboardingReminder(c, '2026-12-12')).toBeNull();
    expect(onboardingReminder(c, '2026-12-18')).toBe('overdue');
    expect(onboardingReminder({ ...c, tasks: done }, '2026-12-11')).toBeNull();
  });

  it('without a due date, reminds a week after the start and weekly after that', () => {
    const c = { startDate: '2026-12-01', dueDate: null, tasks: open };
    expect(onboardingReminder(c, '2026-12-07')).toBeNull();
    expect(onboardingReminder(c, '2026-12-08')).toBe('incomplete');
    expect(onboardingReminder(c, '2026-12-15')).toBe('incomplete');
    expect(onboardingReminder(c, '2026-12-16')).toBeNull();
  });

  it('reads both checklist shapes and ignores junk', () => {
    expect(parseTasks([{ id: 1, title: 'A', done: true }, { label: 'B', done: false }, 'x', null, { done: true }])).toEqual([
      { title: 'A', done: true },
      { title: 'B', done: false },
    ]);
    expect(parseTasks({})).toEqual([]);
  });
});

describe('offboarding reminders', () => {
  it('fires 7 days and 1 day before the last day only', () => {
    expect(offboardingReminder('2026-12-24', '2026-12-17')).toBe('last_day_in_7');
    expect(offboardingReminder('2026-12-18', '2026-12-17')).toBe('last_day_tomorrow');
    expect(offboardingReminder('2026-12-17', '2026-12-17')).toBeNull();
    expect(offboardingReminder('2026-12-20', '2026-12-17')).toBeNull();
  });
});

describe('recipients', () => {
  it('addresses the manager and copies HR without duplicates', () => {
    expect(recipients('Boss@x.com', ['hr@x.com', 'boss@x.com', 'HR@x.com'])).toEqual({ to: ['boss@x.com'], cc: ['hr@x.com'] });
  });

  it('falls back to HR, or nobody', () => {
    expect(recipients(null, ['hr@x.com'])).toEqual({ to: ['hr@x.com'], cc: [] });
    expect(recipients(null, [])).toBeNull();
  });
});
