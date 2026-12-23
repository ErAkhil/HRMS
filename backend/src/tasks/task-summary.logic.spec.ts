import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { dueBefore, isOverdue, PENDING_TASK, rankWorkload, taskListScope, taskSummaryScope } from './task-summary.logic';

const user = (role: JwtPayload['role'], employeeId: string | null) => ({ orgId: 'o1', role, employeeId }) as JwtPayload;

describe('taskSummaryScope', () => {
  it('lets HR and super admins count the whole company, and only it', () => {
    expect(taskSummaryScope(user('HR_ADMIN', 'e1'))).toEqual({ orgId: 'o1' });
    expect(taskSummaryScope(user('SUPER_ADMIN', null))).toEqual({ orgId: 'o1' });
  });

  it('limits managers and employees to tasks they are assigned or created', () => {
    const own = { orgId: 'o1', OR: [{ assigneeId: 'e1' }, { createdById: 'e1' }] };
    expect(taskSummaryScope(user('MANAGER', 'e1'))).toEqual(own);
    expect(taskSummaryScope(user('EMPLOYEE', 'e1'))).toEqual(own);
  });

  it('gives a non-HR account without an employee record nothing, not the company', () => {
    expect(taskSummaryScope(user('EMPLOYEE', null))).toBeNull();
    expect(taskSummaryScope(user('MANAGER', null))).toBeNull();
  });
});

describe('taskListScope', () => {
  it('shows HR and super admins every task in their company', () => {
    expect(taskListScope(user('HR_ADMIN', 'e1'))).toEqual({ orgId: 'o1' });
    expect(taskListScope(user('SUPER_ADMIN', null))).toEqual({ orgId: 'o1' });
  });

  it('shows a manager their own tasks and those of their direct reports', () => {
    expect(taskListScope(user('MANAGER', 'm1'))).toEqual({
      orgId: 'o1',
      OR: [{ assigneeId: 'm1' }, { createdById: 'm1' }, { assignee: { managerId: 'm1' } }],
    });
  });

  it('shows an employee only tasks they are assigned or created, never the company', () => {
    expect(taskListScope(user('EMPLOYEE', 'e1'))).toEqual({ orgId: 'o1', OR: [{ assigneeId: 'e1' }, { createdById: 'e1' }] });
    expect(taskListScope(user('EMPLOYEE', null))).toBeNull();
    expect(taskListScope(user('MANAGER', null))).toBeNull();
  });
});

describe('rankWorkload', () => {
  const row = (assigneeId: string | null, status: string, n: number) => ({ assigneeId, status, _count: { _all: n } });

  it('adds up each person across statuses, busiest first, and skips unassigned tasks', () => {
    expect(rankWorkload([row('b', 'TODO', 1), row('a', 'TODO', 2), row('a', 'DONE', 3), row(null, 'TODO', 9)])).toEqual([
      { id: 'a', tasks: 5, done: 3 },
      { id: 'b', tasks: 1, done: 0 },
    ]);
  });

  it('keeps a stable order for equal workloads, so the same people are shown each time', () => {
    expect(rankWorkload([row('z', 'TODO', 1), row('m', 'TODO', 1)]).map((p) => p.id)).toEqual(['m', 'z']);
  });
});

describe('overdue', () => {
  const due = (day: string, status = 'TODO') => ({ status, dueDate: new Date(`${day}T00:00:00.000Z`) });

  it('starts the day after the due date', () => {
    expect(isOverdue(due('2026-12-23'), '2026-12-23')).toBe(false);
    expect(isOverdue(due('2026-12-22'), '2026-12-23')).toBe(true);
    expect(dueBefore('2026-12-23')).toEqual({ dueDate: { lt: new Date('2026-12-23T00:00:00.000Z') } });
  });

  it('never covers finished tasks or ones without a due date', () => {
    expect(isOverdue(due('2026-12-01', 'DONE'), '2026-12-23')).toBe(false);
    expect(isOverdue({ status: 'TODO', dueDate: null }, '2026-12-23')).toBe(false);
  });
});

describe('PENDING_TASK', () => {
  it('counts every status except DONE as pending', () => {
    expect(PENDING_TASK).toEqual({ status: { not: 'DONE' } });
  });
});
