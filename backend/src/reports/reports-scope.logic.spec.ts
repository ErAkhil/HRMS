import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { reportsReach } from './reports-scope.logic';

const as = (role: JwtPayload['role'], employeeId: string | null = 'me') => ({ sub: 'u1', orgId: 'o1', role, employeeId }) as JwtPayload;

describe('reportsReach', () => {
  it('gives HR and super admins the whole company', () => {
    expect(reportsReach(as('HR_ADMIN'))).toEqual({ scope: 'company', people: { orgId: 'o1', isActive: true }, tasks: { orgId: 'o1' } });
    expect(reportsReach(as('SUPER_ADMIN', null))?.scope).toBe('company');
  });

  it('gives a manager their direct reports and their task board', () => {
    expect(reportsReach(as('MANAGER'))).toEqual({
      scope: 'team',
      people: { orgId: 'o1', managerId: 'me', isActive: true },
      tasks: { orgId: 'o1', OR: [{ assigneeId: 'me' }, { createdById: 'me' }, { assignee: { managerId: 'me' } }] },
    });
  });

  it('gives employees and managers without a profile nothing', () => {
    expect(reportsReach(as('EMPLOYEE'))).toBeNull();
    expect(reportsReach(as('MANAGER', null))).toBeNull();
  });
});
