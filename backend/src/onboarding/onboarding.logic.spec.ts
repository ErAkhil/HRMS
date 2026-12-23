import {
  computeOnboardingSummary,
  daysUntil,
  endsBeforeJoining,
  parseOnboardingTasks,
  toggleOnboardingTask,
} from './onboarding.logic';

describe('onboarding.logic', () => {
  it('parses raw task arrays safely', () => {
    const parsed = parseOnboardingTasks([
      { id: 1, title: 'IT Setup', done: true },
      { title: 'Badge', done: false },
      null,
    ]);
    expect(parsed).toEqual([
      { id: 1, title: 'IT Setup', done: true },
      { id: 2, title: 'Badge', done: false },
    ]);
  });

  it('parses JSON-stringified tasks with string IDs from seeded records', () => {
    const raw = JSON.stringify([
      { id: '1', title: 'HR paperwork', done: true },
      { id: '2', title: 'Setup dev environment', done: false },
    ]);
    expect(parseOnboardingTasks(raw)).toEqual([
      { id: 1, title: 'HR paperwork', done: true },
      { id: 2, title: 'Setup dev environment', done: false },
    ]);
  });

  it('toggles a matching task and flags missing tasks', () => {
    const tasks = [
      { id: 1, title: 'IT Setup', done: false },
      { id: 2, title: 'HR Docs', done: false },
    ];
    const hit = toggleOnboardingTask(tasks, 2, true);
    expect(hit.found).toBe(true);
    expect(hit.tasks[1].done).toBe(true);

    const miss = toggleOnboardingTask(tasks, 99, true);
    expect(miss.found).toBe(false);
  });

  it('computes progress and transitions status to COMPLETED when all tasks are done', () => {
    expect(
      computeOnboardingSummary([
        { id: 1, title: 'A', done: false },
        { id: 2, title: 'B', done: false },
      ]),
    ).toEqual({ total: 2, completed: 0, pending: 2, progress: 0, status: 'NOT_STARTED' });

    expect(
      computeOnboardingSummary([
        { id: 1, title: 'A', done: true },
        { id: 2, title: 'B', done: false },
      ]),
    ).toEqual({ total: 2, completed: 1, pending: 1, progress: 50, status: 'IN_PROGRESS' });

    expect(
      computeOnboardingSummary([
        { id: 1, title: 'A', done: true },
        { id: 2, title: 'B', done: true },
      ]),
    ).toEqual({ total: 2, completed: 2, pending: 0, progress: 100, status: 'COMPLETED' });
  });
});

describe('dates', () => {
  it('counts days until a due date and goes negative once it is overdue', () => {
    const now = new Date('2026-12-23T10:00:00Z');
    expect(daysUntil(new Date('2026-12-26'), now)).toBe(3);
    expect(daysUntil(new Date('2026-12-23'), now)).toBe(0);
    expect(daysUntil(new Date('2026-12-20'), now)).toBe(-3);
  });

  it('finds a last day before the join day, whatever time the join date carries', () => {
    const joined = new Date('2026-12-10T09:30:00Z');
    expect(endsBeforeJoining(new Date('2026-12-09'), joined)).toBe(true);
    expect(endsBeforeJoining(new Date('2026-12-10'), joined)).toBe(false);
  });
});
