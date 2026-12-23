import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { OWNER_ACCOUNT } from '../auth/owner-account';
import { offboardableEmployees } from './offboarding-scope';

const as = (role: JwtPayload['role']) => offboardableEmployees({ sub: 'u1', orgId: 'o1', employeeId: 'e1', role } as JwtPayload);

describe('offboardableEmployees', () => {
  it('limits managers to their direct reports, never HR or super admins', () => {
    expect(as('MANAGER')).toEqual({ orgId: 'o1', managerId: 'e1', user: { role: { in: ['MANAGER', 'EMPLOYEE'] } }, NOT: [{ user: OWNER_ACCOUNT }, { id: 'e1' }] });
  });

  it('keeps super admins out of reach of HR', () => {
    expect(as('HR_ADMIN')).toEqual({ orgId: 'o1', user: { role: { in: ['HR_ADMIN', 'MANAGER', 'EMPLOYEE'] } }, NOT: [{ user: OWNER_ACCOUNT }, { id: 'e1' }] });
  });

  it('gives employees nothing', () => {
    expect(as('EMPLOYEE')).toBeNull();
  });
});
