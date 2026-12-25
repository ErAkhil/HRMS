import { BadRequestException } from '@nestjs/common';
import { setup, type Setup } from './employees.mock-spec';

// 20:00 UTC on the 23rd is already the 24th in the company's time zone.
const lastDay = new Date('2026-12-24');
beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-23T20:00:00Z') }));
afterEach(() => jest.useRealTimers());

describe('deactivating someone with direct reports', () => {
  const leaving = () => {
    const s = setup();
    s.table.e1.managerId = 'm1';
    s.table.e2.managerId = 'm1';
    s.table.gone.managerId = 'm1';
    return s;
  };
  const deactivate = (s: Setup, reassignTo?: string | null) =>
    s.accounts.deactivate('m1', { ...s.as('HR_ADMIN'), employeeId: 'me' }, reassignTo === undefined ? {} : { reassignTo }, '1.2.3.4');
  const deactivated = (s: Setup) => expect(s.prisma.employee.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { isActive: false, endDate: lastDay } });

  it('moves the active reports to the chosen manager in the same transaction', async () => {
    const s = leaving();
    await expect(deactivate(s, 'top')).resolves.toEqual({ success: true, reassigned: 2 });
    expect(s.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(s.prisma.employee.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['e1', 'e2'] }, orgId: 'o1' }, data: { managerId: 'top' } });
    deactivated(s);
    expect(s.sessions.invalidate).toHaveBeenCalledWith('u-m1');
    expect(s.audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      action: 'employee.manager_changed', details: 'm1 L was deactivated. Reports to top L: e1 L, e2 L',
    }));
  });

  it('leaves them without a manager when asked to with null', async () => {
    const s = leaving();
    await deactivate(s, null);
    expect(s.prisma.employee.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { managerId: null } }));
    deactivated(s);
  });

  it('moves them to the leaver\'s own manager when no choice is sent, and says it was automatic', async () => {
    const s = leaving();
    await expect(deactivate(s)).resolves.toEqual({ success: true, reassigned: 2 });
    expect(s.prisma.employee.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { managerId: 'top' } }));
    expect(s.audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      details: 'Automatically, because m1 L left. Reports to top L: e1 L, e2 L',
    }));
    deactivated(s);
  });

  it.each([
    ['has no manager', (s: Setup) => { s.table.m1.managerId = null; }],
    ['has an inactive manager', (s: Setup) => { s.table.top.isActive = false; }],
    ['has a manager in another company', (s: Setup) => { s.table.m1.managerId = 'x1'; }],
  ])('leaves them without a manager by default when the leaver %s', async (_, arrange) => {
    const s = leaving();
    arrange(s);
    await expect(deactivate(s)).resolves.toEqual({ success: true, reassigned: 2 });
    expect(s.prisma.employee.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { managerId: null } }));
    deactivated(s);
  });

  it('changes nothing about reports when the leaver had none', async () => {
    const s = setup();
    await expect(deactivate(s)).resolves.toEqual({ success: true, reassigned: 0 });
    expect(s.prisma.employee.updateMany).not.toHaveBeenCalled();
    expect(s.audit.log).not.toHaveBeenCalled();
    deactivated(s);
  });

  it.each([
    ['someone in another company', 'x1', /not found/],
    ['the person leaving', 'm1', /staying/],
    ['one of the reports themselves', 'e1', /themselves/],
    ['someone inactive', 'gone', /active/],
  ])('refuses %s and deactivates nobody', async (_, reassignTo, message) => {
    const s = leaving();
    await expect(deactivate(s, reassignTo)).rejects.toThrow(message);
    await expect(deactivate(s, reassignTo)).rejects.toBeInstanceOf(BadRequestException);
    expect(s.prisma.employee.updateMany).not.toHaveBeenCalled();
    expect(s.prisma.employee.update).not.toHaveBeenCalled();
    expect(s.sessions.invalidate).not.toHaveBeenCalled();
  });

  it('refuses a new manager who reports to one of the people being moved', async () => {
    const s = leaving();
    s.table.x1 = { ...s.table.x1, orgId: 'o1', managerId: 'e2' };
    await expect(deactivate(s, 'x1')).rejects.toThrow(/loop/);
    expect(s.prisma.employee.update).not.toHaveBeenCalled();
  });
});

describe('what deactivating someone records', () => {
  const deactivate = (s: Setup, id = 'e1') => s.accounts.deactivate(id, { ...s.as('HR_ADMIN'), employeeId: 'me' });

  it('saves today in the company time zone as the last day', async () => {
    const s = setup();
    await deactivate(s);
    expect(s.tx.organization.findUniqueOrThrow).toHaveBeenCalledWith({ where: { id: 'o1' }, select: { timezone: true } });
    expect(s.prisma.employee.update).toHaveBeenCalledWith({ where: { id: 'e1' }, data: { isActive: false, endDate: lastDay } });
  });

  it('brings a later scheduled last day forward to today, and adds none to someone who was already off', async () => {
    const s = setup();
    s.table.e1.endDate = new Date('2099-01-31');
    await deactivate(s);
    await deactivate(s, 'gone');
    const [[first]] = s.prisma.employee.update.mock.calls as [{ data: { endDate?: Date } }][];
    expect(first.data.endDate!.getTime()).toBeLessThan(new Date('2099-01-31').getTime());
    expect(s.prisma.employee.update).toHaveBeenNthCalledWith(2, { where: { id: 'gone' }, data: { isActive: false } });
  });

  it('cancels their pending leave and claims in the same transaction', async () => {
    const s = setup();
    await deactivate(s);
    expect(s.tx.claim.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'REJECTED' }) as unknown }));
    expect(s.tx.leaveRequest.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { employeeId: { in: ['e1'] }, status: 'PENDING', employee: { orgId: 'o1' } } }));
  });

  it('raises the token version, so old sessions stay ended after switching them back on', async () => {
    const s = setup();
    await deactivate(s);
    expect(s.tx.user.update).toHaveBeenCalledWith({ where: { id: 'u-e1' }, data: { isActive: false, tokenVersion: { increment: 1 } } });
  });

  it('takes them off as head of their departments', async () => {
    const s = setup();
    await deactivate(s);
    expect(s.tx.department.updateMany).toHaveBeenCalledWith({ where: { orgId: 'o1', headId: { in: ['e1'] } }, data: { headId: null } });
  });
});

describe('resetting a password', () => {
  it('is audited without the password', async () => {
    const s = setup();
    s.prisma.employee.findFirst.mockResolvedValue({ ...s.table.e1, user: { role: 'EMPLOYEE', isActive: true, email: 'e1@x.com' } });
    const { tempPassword } = await s.accounts.resetPassword('e1', s.as('HR_ADMIN'), '1.2.3.4');
    expect(s.audit.log).toHaveBeenCalledWith(expect.objectContaining({ sub: 'me' }), expect.objectContaining({
      action: 'employee.password_reset', resource: 'Employee: e1 L', ipAddress: '1.2.3.4',
    }));
    expect(JSON.stringify(s.audit.log.mock.calls)).not.toContain(tempPassword);
  });

  it('closes open reset links and invitations with the temporary password', async () => {
    const s = setup();
    s.prisma.employee.findFirst.mockResolvedValue({ ...s.table.e1, user: { role: 'EMPLOYEE', isActive: true, email: 'e1@x.com' } });
    await s.accounts.resetPassword('e1', s.as('HR_ADMIN'));
    expect(s.prisma.passwordResetToken.updateMany).toHaveBeenCalledWith({ where: { userId: 'u-e1', usedAt: null }, data: { usedAt: expect.any(Date) as unknown } });
    expect(s.prisma.invitation.updateMany).toHaveBeenCalledWith({ where: { userId: 'u-e1', acceptedAt: null, revokedAt: null }, data: { revokedAt: expect.any(Date) as unknown } });
  });
});
