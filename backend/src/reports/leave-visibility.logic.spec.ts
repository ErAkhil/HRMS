import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { COLLEAGUE_LEAVE_LABEL, calendarLeaves, shownLeaveType } from './leave-visibility.logic';

const as = (role: JwtPayload['role'], employeeId: string | null = 'me') =>
  ({ sub: 'u1', orgId: 'o1', employeeId, role }) as JwtPayload;
const APPROVED_TIME_OFF = { status: 'APPROVED', leaveType: { not: 'WORK_FROM_HOME' } };

describe('calendarLeaves', () => {
  it('gives employees approved time off plus their own requests', () => {
    expect(calendarLeaves(as('EMPLOYEE'))).toMatchObject({
      employee: { orgId: 'o1' },
      OR: [APPROVED_TIME_OFF, { employeeId: 'me' }],
    });
    expect(calendarLeaves(as('EMPLOYEE')).OR).toHaveLength(2);
  });

  it('adds every request of direct reports for managers', () => {
    expect(calendarLeaves(as('MANAGER')).OR).toEqual([
      APPROVED_TIME_OFF, { employeeId: 'me' }, { employee: { orgId: 'o1', managerId: 'me' } },
    ]);
  });

  it.each(['HR_ADMIN', 'SUPER_ADMIN'] as const)('gives %s every request in their org', (role) => {
    expect(calendarLeaves(as(role, null))).toMatchObject({
      employee: { orgId: 'o1' },
      OR: [APPROVED_TIME_OFF, { employee: { orgId: 'o1' } }],
    });
  });

  it('never widens the scope for accounts without an employee profile', () => {
    expect(calendarLeaves(as('MANAGER', null)).OR).toEqual([APPROVED_TIME_OFF]);
  });
});

describe('shownLeaveType', () => {
  const leave = (employeeId: string, managerId: string | null = null) => ({ employeeId, leaveType: 'SICK', employee: { managerId } });

  it('hides the type of a colleague’s leave', () => {
    expect(shownLeaveType(as('EMPLOYEE'), leave('other'))).toBe(COLLEAGUE_LEAVE_LABEL);
    expect(shownLeaveType(as('MANAGER'), leave('other', 'another-manager'))).toBe(COLLEAGUE_LEAVE_LABEL);
  });

  it('shows the type of your own leave and, to managers, of direct reports', () => {
    expect(shownLeaveType(as('EMPLOYEE'), leave('me'))).toBe('SICK');
    expect(shownLeaveType(as('MANAGER'), leave('other', 'me'))).toBe('SICK');
  });

  it('does not treat a former manager with the EMPLOYEE role as a manager', () => {
    expect(shownLeaveType(as('EMPLOYEE'), leave('other', 'me'))).toBe(COLLEAGUE_LEAVE_LABEL);
  });

  it('does not match a missing manager with a missing employee profile', () => {
    expect(shownLeaveType(as('MANAGER', null), leave('other', null))).toBe(COLLEAGUE_LEAVE_LABEL);
  });

  it('shows everything to HR', () => {
    expect(shownLeaveType(as('HR_ADMIN', null), leave('other'))).toBe('SICK');
  });
});
