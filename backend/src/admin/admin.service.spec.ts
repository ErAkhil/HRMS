import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { seatState } from '../plan/seat-limits.logic';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ToggleActiveDto } from './dto/toggle-active.dto';
import { OFF, as, setup, type Target } from './admin.mock-spec';

describe('AdminService.getOrgUsers', () => {
  it('is limited to the own company, for a super admin too', async () => {
    const { service, prisma } = setup({ orgId: 'o1', role: 'EMPLOYEE' });
    await service.getOrgUsers(as('SUPER_ADMIN'), { search: 'admin@apex.com', role: 'HR_ADMIN' });
    const where = expect.objectContaining({ orgId: 'o1', role: 'HR_ADMIN' }) as object;
    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
    expect(prisma.user.count).toHaveBeenCalledWith({ where });
  });

  it('returns one page, with the number of matches and of all accounts', async () => {
    const { service, prisma } = setup({ orgId: 'o1', role: 'EMPLOYEE' });
    prisma.user.count.mockResolvedValueOnce(30).mockResolvedValueOnce(80);
    const result = await service.getOrgUsers(as('HR_ADMIN'), { page: 2, search: 'a' });
    expect(result).toEqual({ items: [], total: 30, page: 2, pageSize: 25, userCount: 80 });
    expect(prisma.user.count).toHaveBeenLastCalledWith({ where: { orgId: 'o1' } });
    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
      skip: 25, take: 25, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }));
  });

  it('needs every searched word, so a full name finds one person', async () => {
    const { service, prisma } = setup({ orgId: 'o1', role: 'EMPLOYEE' });
    await service.getOrgUsers(as('HR_ADMIN'), { search: '  Asha  Rao ' });
    const [[{ where }]] = prisma.user.findMany.mock.calls as [[{ where: { AND: object[] } }]];
    expect(where.AND).toHaveLength(2);
    expect(where.AND[1]).toEqual({ OR: [
      { email: { contains: 'Rao', mode: 'insensitive' } },
      { employee: { firstName: { contains: 'Rao', mode: 'insensitive' } } },
      { employee: { lastName: { contains: 'Rao', mode: 'insensitive' } } },
    ] });
  });
});

describe('AdminService.updateUserRole', () => {
  it.each(['HR_ADMIN', 'SUPER_ADMIN'] as const)('hides people of another company from a %s', async (role) => {
    const { service, prisma } = setup({ orgId: 'o2', role: 'EMPLOYEE' });
    await expect(service.updateUserRole({ userId: 'u1', role: 'MANAGER' }, as(role), 'ip')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.toggleUserActive('u1', as(role), 'ip', { isActive: false })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('drops the cached session state after saving the role', async () => {
    const { service, prisma, sessions } = setup({ orgId: 'o1', role: 'HR_ADMIN' });
    await service.updateUserRole({ userId: 'u1', role: 'EMPLOYEE' }, as('HR_ADMIN'), 'ip');
    expect(sessions.invalidate).toHaveBeenCalledWith('u1');
    expect(prisma.user.update.mock.invocationCallOrder[0]).toBeLessThan(sessions.invalidate.mock.invocationCallOrder[0]);
  });

  it.each([
    ['grant', 'EMPLOYEE', 'SUPER_ADMIN'],
    ['change', 'SUPER_ADMIN', 'EMPLOYEE'],
  ] as const)('stops an HR admin who tries to %s SUPER_ADMIN', async (_what, from, to) => {
    const { service, prisma } = setup({ orgId: 'o1', role: from });
    await expect(service.updateUserRole({ userId: 'u1', role: to }, as('HR_ADMIN'), 'ip')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

});

describe('AdminService.updateUserRole on yourself', () => {
  it('refuses, so the only HR admin cannot lock the company out', async () => {
    const { service, prisma } = setup({ orgId: 'o1', role: 'HR_ADMIN' });
    await expect(service.updateUserRole({ userId: 'me', role: 'EMPLOYEE' }, as('HR_ADMIN'), 'ip')).rejects.toThrow('You cannot change your own role');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});

describe('AdminService.toggleUserActive', () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 11, 23, 15, 0) }));
  afterEach(() => jest.useRealTimers());

  const toggle = async (isActive: boolean, employee: Target['employee']) => {
    const mocks = setup({ orgId: 'o1', role: 'EMPLOYEE', isActive, employee });
    await mocks.service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: !isActive });
    expect(mocks.sessions.invalidate).toHaveBeenCalledWith('u1');
    return mocks;
  };

  it.each([true, false])('flips the user and employee together from isActive=%s', async (isActive) => {
    const { prisma } = await toggle(isActive, { id: 'e1', exitReason: null, endDate: null });
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: isActive ? OFF : { isActive: true } });
    expect(prisma.employee.update).toHaveBeenCalledWith({ where: { id: 'e1' }, data: isActive ? { isActive: false, endDate: new Date('2026-12-23') } : { isActive: true } });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('handles a user without an employee record', async () => {
    const { prisma } = await toggle(false, null);
    expect(prisma.user.update).toHaveBeenCalled();
    expect(prisma.employee.update).not.toHaveBeenCalled();
  });

  it.each([
    ['last week', new Date(2026, 11, 16)],
    ['today', new Date(2026, 11, 23)],
  ])('clears an exit dated %s so the nightly job leaves them active', async (_when, endDate) => {
    const { prisma, audit } = await toggle(false, { id: 'e1', exitReason: 'Resignation', endDate });
    expect(prisma.employee.update).toHaveBeenCalledWith({
      where: { id: 'e1' },
      data: { isActive: true, exitReason: null, endDate: null },
    });
    expect(audit.log).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ details: expect.stringContaining('reason: Resignation') as unknown }),
    );
  });

  it('clears an exit scheduled for a later day too, with its checklist: they are back', async () => {
    const { prisma } = await toggle(false, { id: 'e1', exitReason: 'Resignation', endDate: new Date(2026, 11, 24) });
    expect(prisma.employee.update).toHaveBeenCalledWith({ where: { id: 'e1' }, data: { isActive: true, exitReason: null, endDate: null } });
    expect(prisma.exitChecklist.deleteMany).toHaveBeenCalledWith({ where: { employeeId: 'e1' } });
  });

  it('moves someone switched back on away from a manager who left meanwhile, by the reassignment rule', async () => {
    const mocks = setup({ orgId: 'o1', role: 'EMPLOYEE', isActive: false, employee: { id: 'e1', exitReason: null, endDate: null, firstName: 'N', lastName: 'K', managerId: 'deepa' } });
    mocks.prisma.employee.findFirst.mockImplementation(({ where }: { where: { id: string } }) => Promise.resolve(
      where.id === 'deepa' ? { id: 'deepa', isActive: false, managerId: null } : null));
    await mocks.service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: true });
    expect(mocks.prisma.employee.updateMany).toHaveBeenCalledWith({ where: { id: 'e1', orgId: 'o1' }, data: { managerId: null } });
    expect(mocks.audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ details: expect.stringContaining('because their manager left') as unknown }));
  });

  it('cancels pending leave and rejects pending claims when switching someone off', async () => {
    const { prisma } = await toggle(true, { id: 'e1', exitReason: null, endDate: null });
    expect(prisma.claim.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { employeeId: { in: ['e1'] }, status: 'PENDING', employee: { orgId: 'o1' } },
    }));
  });

  it('brings a later scheduled exit forward to today when switching someone off', async () => {
    const { prisma } = await toggle(true, { id: 'e1', exitReason: 'Resignation', endDate: new Date('2026-12-31') });
    expect(prisma.employee.update).toHaveBeenCalledWith({ where: { id: 'e1' }, data: { isActive: false, endDate: new Date('2026-12-23') } });
  });

  it('keeps the exit details when deactivating', async () => {
    const { prisma } = await toggle(true, { id: 'e1', exitReason: 'Resignation', endDate: new Date(2026, 11, 16) });
    expect(prisma.employee.update).toHaveBeenCalledWith({ where: { id: 'e1' }, data: { isActive: false } });
  });
});

describe('AdminService.toggleUserActive from a stale page', () => {
  it.each([true, false])('does nothing when the account already has isActive=%s', async (isActive) => {
    const { service, prisma, audit, sessions, seats } = setup({ orgId: 'o1', role: 'EMPLOYEE', isActive, employee: { id: 'e1', exitReason: null, endDate: null } });
    await expect(service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive })).resolves.toEqual({ isActive, reassigned: 0, newManagerId: null, seatWarning: null });
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.employee.update).not.toHaveBeenCalled();
    expect(seats.assertCanAdd).not.toHaveBeenCalled();
    expect(sessions.invalidate).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('locks the account before reading it', async () => {
    const { service, prisma } = setup({ orgId: 'o1', role: 'EMPLOYEE', isActive: true, employee: null });
    await service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: false });
    const [[sql]] = prisma.$queryRaw.mock.calls as [[TemplateStringsArray]];
    expect(sql.join('?')).toContain('FOR UPDATE');
    expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(prisma.user.findUnique.mock.invocationCallOrder[0]);
  });

  it('needs the wanted state as a real boolean', async () => {
    const valid = async (body: object) => (await validate(plainToInstance(ToggleActiveDto, body))).length === 0;
    expect(await valid({ isActive: false })).toBe(true);
    for (const body of [{}, { isActive: 'false' }, { reassignTo: 'boss' }]) expect(await valid(body)).toBe(false);
  });

  it('takes someone switched off out of the department heads, and nobody switched on', async () => {
    const off = setup({ orgId: 'o1', role: 'MANAGER', isActive: true, employee: { id: 'e1', exitReason: null, endDate: null } });
    await off.service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: false });
    expect(off.prisma.department.updateMany).toHaveBeenCalledWith({ where: { orgId: 'o1', headId: { in: ['e1'] } }, data: { headId: null } });
    const on = setup({ orgId: 'o1', role: 'MANAGER', isActive: false, employee: { id: 'e1', exitReason: null, endDate: null } });
    await on.service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: true });
    expect(on.prisma.department.updateMany).not.toHaveBeenCalled();
  });
});

describe('the platform owner account', () => {
  const owner = { orgId: 'o1', role: 'SUPER_ADMIN', email: 'admin@monja.com' } as const;

  it('cannot be deactivated or demoted, even by another super admin', async () => {
    const { service, prisma } = setup({ ...owner, isActive: true });
    await expect(service.toggleUserActive('u1', as('SUPER_ADMIN'), 'ip', { isActive: false })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.updateUserRole({ userId: 'u1', role: 'EMPLOYEE' }, as('SUPER_ADMIN'), 'ip')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it.each(['admin@monja.com', 'admin@unikove.com'])('cannot be copied by promoting someone who signs in as %s', async (email) => {
    const { service, prisma } = setup({ orgId: 'o1', role: 'EMPLOYEE', email });
    await expect(service.updateUserRole({ userId: 'u1', role: 'SUPER_ADMIN' }, as('SUPER_ADMIN'), 'ip')).rejects.toThrow('reserved for the platform owner');
    expect(prisma.user.update).not.toHaveBeenCalled();
    await service.updateUserRole({ userId: 'u1', role: 'MANAGER' }, as('SUPER_ADMIN'), 'ip');
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
  });

  it('can be switched back on', async () => {
    const { service, prisma } = setup({ ...owner, isActive: false, employee: null });
    await service.toggleUserActive('u1', as('SUPER_ADMIN'), 'ip', { isActive: true });
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { isActive: true } });
  });

  it('leaves other super admins manageable', async () => {
    const { service, prisma } = setup({ ...owner, email: 'other@monja.com', isActive: true, employee: null });
    await service.toggleUserActive('u1', as('SUPER_ADMIN'), 'ip', { isActive: false });
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: OFF });
  });
});

describe('AdminService.toggleUserActive with direct reports', () => {
  const reports = [{ id: 'r1', firstName: 'R', lastName: 'One' }, { id: 'r2', firstName: 'R', lastName: 'Two' }];
  const people: Record<string, { id: string; orgId: string; isActive: boolean; managerId: string | null; firstName: string; lastName: string }> = {
    boss: { id: 'boss', orgId: 'o1', isActive: true, managerId: null, firstName: 'Big', lastName: 'Boss' },
    other: { id: 'other', orgId: 'o2', isActive: true, managerId: null, firstName: 'Out', lastName: 'Sider' },
  };
  const leaving = (managerId: string | null = 'boss') => {
    const mocks = setup({ orgId: 'o1', role: 'MANAGER', isActive: true, employee: { id: 'm1', exitReason: null, endDate: null, firstName: 'Mo', lastName: 'Ved', managerId } });
    mocks.prisma.employee.findMany.mockResolvedValue(reports);
    mocks.prisma.employee.findFirst.mockImplementation(({ where }: { where: { id: string; orgId: string } }) => {
      const p = people[where.id];
      return Promise.resolve(p && p.orgId === where.orgId ? p : null);
    });
    return mocks;
  };
  const movedTo = (prisma: ReturnType<typeof setup>['prisma']) => (prisma.employee.updateMany.mock.calls as [{ data: { managerId: string | null } }][]).map(([a]) => a.data.managerId);

  it('by default moves them to the departing person\'s own manager, in the same transaction, and logs it', async () => {
    const { service, prisma, audit } = leaving();
    await expect(service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: false })).resolves.toEqual({ isActive: false, reassigned: 2, newManagerId: 'boss', seatWarning: null });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.employee.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ orgId: 'o1', managerId: 'm1', isActive: true }) as unknown }));
    expect(movedTo(prisma)).toEqual(['boss']);
    expect(prisma.employee.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { isActive: false, endDate: expect.any(Date) as Date } });
    expect(audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      action: 'employee.manager_changed', details: 'Automatically, because Mo Ved left. Reports to Big Boss: R One, R Two',
    }));
  });

  it('falls back to no manager when the departing person\'s manager is in another company', async () => {
    const { service, prisma } = leaving('other');
    await service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: false });
    expect(movedTo(prisma)).toEqual([null]);
  });

  it('follows an explicit choice, including null', async () => {
    const a = leaving(null);
    await a.service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: false, reassignTo: 'boss' });
    expect(movedTo(a.prisma)).toEqual(['boss']);
    const b = leaving();
    await b.service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: false, reassignTo: null });
    expect(movedTo(b.prisma)).toEqual([null]);
  });

  it('refuses an explicit manager from another company and switches nobody off', async () => {
    const { service, prisma, sessions } = leaving();
    await expect(service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: false, reassignTo: 'other' })).rejects.toThrow(/not found/);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(sessions.invalidate).not.toHaveBeenCalled();
  });

  it('moves nobody when switching someone back on', async () => {
    const mocks = setup({ orgId: 'o1', role: 'MANAGER', isActive: false, employee: { id: 'm1', exitReason: null, endDate: null } });
    await mocks.service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: true, reassignTo: null });
    expect(mocks.prisma.employee.findMany).not.toHaveBeenCalled();
    expect(mocks.prisma.employee.updateMany).not.toHaveBeenCalled();
  });
});

describe('AdminService.toggleUserActive and seats', () => {
  const person = (isActive: boolean) => setup({ orgId: 'o1', role: 'EMPLOYEE', isActive, employee: { id: 'e1', exitReason: null, endDate: null } });

  it('takes a seat when switching someone back on, inside the transaction, and warns near the limit', async () => {
    const { service, seats, prisma } = person(false);
    seats.assertCanAdd.mockResolvedValue(seatState(11, 'BASIC'));
    await expect(service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: true })).resolves.toMatchObject({ isActive: true, seatWarning: { used: 11, overLimit: true } });
    expect(seats.assertCanAdd).toHaveBeenCalledWith('o1', 1, prisma);
  });

  it('keeps them off when the plan is full', async () => {
    const { service, seats, prisma, sessions } = person(false);
    seats.assertCanAdd.mockRejectedValue(new ForbiddenException({ code: 'SEAT_LIMIT', message: 'full' }));
    await expect(service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: true })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(sessions.invalidate).not.toHaveBeenCalled();
  });

  it('needs no seat to switch someone off, or a login without an employee record on', async () => {
    const off = person(true);
    await off.service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: false });
    expect(off.seats.assertCanAdd).not.toHaveBeenCalled();
    const bare = setup({ orgId: 'o1', role: 'EMPLOYEE', isActive: false, employee: null });
    await bare.service.toggleUserActive('u1', as('HR_ADMIN'), 'ip', { isActive: true });
    expect(bare.seats.assertCanAdd).not.toHaveBeenCalled();
  });
});
