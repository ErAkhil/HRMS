import { advance, chainProblem, currentLevel, type Level } from './approval-routing.logic';

const lvl = (level: number, extra: Partial<Level> = {}): Level => ({
  level, kind: 'MANAGER', role: null, userId: null, autoApprove: false, status: 'WAITING', ...extra,
});

describe('approval routing', () => {
  it('opens the first level that has approvers', () => {
    const r = advance([lvl(1), lvl(2)], new Map([[1, ['m']], [2, ['hr']]]), null);
    expect(r.changes).toEqual([{ level: 1, status: 'PENDING' }]);
    expect(r.done).toBe(false);
  });

  it('skips levels nobody can decide', () => {
    const r = advance([lvl(1), lvl(2)], new Map([[1, []], [2, ['hr']]]), null);
    expect(r.changes).toEqual([{ level: 1, status: 'SKIPPED' }, { level: 2, status: 'PENDING' }]);
  });

  it('falls back to HR when every level is empty and nobody approved', () => {
    const r = advance([lvl(1), lvl(2)], new Map([[1, []], [2, []]]), null);
    expect(r).toMatchObject({ done: false, needsFallback: true });
  });

  it('moves to the next level after an approval', () => {
    const levels = [lvl(1, { status: 'APPROVED' }), lvl(2)];
    const r = advance(levels, new Map([[2, ['hr']]]), 'm');
    expect(r.changes).toEqual([{ level: 2, status: 'PENDING' }]);
  });

  it('auto-approves a later level after a person approved', () => {
    const levels = [lvl(1, { status: 'APPROVED' }), lvl(2, { autoApprove: true }), lvl(3)];
    const r = advance(levels, new Map([[2, ['x']], [3, ['hr']]]), 'm');
    expect(r.changes).toEqual([{ level: 2, status: 'APPROVED', auto: true }, { level: 3, status: 'PENDING' }]);
  });

  it("doesn't ask the same person twice", () => {
    const levels = [lvl(1, { status: 'APPROVED' }), lvl(2, { kind: 'ROLE', role: 'HR_ADMIN' })];
    const r = advance(levels, new Map([[2, ['hr', 'm']]]), 'm');
    expect(r).toMatchObject({ changes: [{ level: 2, status: 'APPROVED', auto: true }], done: true });
  });

  it('finishes when the last level is approved', () => {
    const r = advance([lvl(1, { status: 'APPROVED' })], new Map(), 'm');
    expect(r).toMatchObject({ changes: [], done: true, needsFallback: false });
  });

  it('finds the waiting level', () => {
    expect(currentLevel([lvl(1, { status: 'APPROVED' }), lvl(2, { status: 'PENDING' })])?.level).toBe(2);
    expect(currentLevel([lvl(1, { status: 'APPROVED' })])).toBeNull();
  });
});

describe('chain definitions', () => {
  it('validates levels', () => {
    expect(chainProblem([])).toMatch(/1 to 3/);
    expect(chainProblem([{ kind: 'MANAGER' }, { kind: 'MANAGER' }, { kind: 'MANAGER' }, { kind: 'MANAGER' }])).toMatch(/1 to 3/);
    expect(chainProblem([{ kind: 'ROLE', role: 'EMPLOYEE' }])).toMatch(/role/);
    expect(chainProblem([{ kind: 'USER' }])).toMatch(/who approves/);
    expect(chainProblem([{ kind: 'MANAGER', autoApprove: true }])).toMatch(/first level/);
    expect(chainProblem([{ kind: 'MANAGER' }, { kind: 'ROLE', role: 'HR_ADMIN', autoApprove: true }])).toBeNull();
  });
});
