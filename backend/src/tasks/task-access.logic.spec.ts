import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { assignableEmployees, assigneeProblem, mayReassignTasks, projectDatesProblem, taskWriteProblem, taskWriteScope } from './task-access.logic';

const user = (role: JwtPayload['role'], employeeId: string | null = 'me') => ({ orgId: 'o1', role, employeeId }) as JwtPayload;

describe('taskWriteScope', () => {
  it('limits a manager to the tasks they can list, plus the id', () => {
    expect(taskWriteScope(user('MANAGER'), 't1')).toEqual({
      AND: [{ orgId: 'o1', OR: [{ assigneeId: 'me' }, { createdById: 'me' }, { assignee: { managerId: 'me' } }] }, { id: 't1' }],
    });
  });

  it('lets HR reach any task of their company only', () => {
    expect(taskWriteScope(user('HR_ADMIN'), 't1')).toEqual({ AND: [{ orgId: 'o1' }, { id: 't1' }] });
  });

  it('gives an account without an employee record nothing', () => {
    expect(taskWriteScope(user('MANAGER', null), 't1')).toBeNull();
  });
});

describe('taskWriteProblem', () => {
  const mine = { createdById: 'me', assigneeId: null };
  const assigned = { createdById: 'boss', assigneeId: 'me' };
  it('lets an employee edit tasks they made or are given, but delete only ones they made', () => {
    expect(taskWriteProblem(user('EMPLOYEE'), mine, 'delete')).toBeNull();
    expect(taskWriteProblem(user('EMPLOYEE'), assigned, 'edit')).toBeNull();
    expect(taskWriteProblem(user('EMPLOYEE'), assigned, 'delete')).toBe('You cannot delete this task');
  });

  it('leaves managers and HR to the visibility scope', () => {
    expect(taskWriteProblem(user('MANAGER'), assigned, 'delete')).toBeNull();
  });
});

describe('assignableEmployees', () => {
  it('offers only active people within reach', () => {
    expect(assignableEmployees(user('HR_ADMIN'))).toEqual({ orgId: 'o1', isActive: true });
    expect(assignableEmployees(user('MANAGER'))).toEqual({ orgId: 'o1', isActive: true, OR: [{ id: 'me' }, { managerId: 'me' }] });
    expect(assignableEmployees(user('EMPLOYEE'))).toEqual({ orgId: 'o1', isActive: true, id: 'me' });
    expect(assignableEmployees(user('EMPLOYEE', null))).toBeNull();
  });
});

describe('assigneeProblem', () => {
  const report = { id: 'r1', isActive: true, managerId: 'me' };
  const stranger = { id: 's1', isActive: true, managerId: 'other' };
  it('refuses anyone who is no longer active, even for HR', () => {
    expect(assigneeProblem(user('HR_ADMIN'), { ...report, isActive: false })).toMatch(/no longer active/);
  });

  it('lets a manager assign themselves and their reports only', () => {
    expect(assigneeProblem(user('MANAGER'), report)).toBeNull();
    expect(assigneeProblem(user('MANAGER'), { id: 'me', isActive: true, managerId: 'x' })).toBeNull();
    expect(assigneeProblem(user('MANAGER'), stranger)).toMatch(/direct reports/);
  });

  it('lets an employee assign only themselves, and HR anyone active', () => {
    expect(assigneeProblem(user('EMPLOYEE'), report)).toBe('You can assign tasks only to yourself');
    expect(assigneeProblem(user('HR_ADMIN'), stranger)).toBeNull();
  });
});

describe('mayReassignTasks', () => {
  it('is for managers and HR, not employees', () => {
    expect(mayReassignTasks(user('MANAGER'))).toBe(true);
    expect(mayReassignTasks(user('EMPLOYEE'))).toBe(false);
  });
});

describe('projectDatesProblem', () => {
  it('refuses a due date before the start date', () => {
    expect(projectDatesProblem('2026-12-31', '2026-01-01')).toMatch(/before the start/);
    expect(projectDatesProblem('2026-12-31', '2026-12-31')).toBeNull();
    expect(projectDatesProblem(null, '2026-01-01')).toBeNull();
  });
});
