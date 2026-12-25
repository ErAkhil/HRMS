import { OWNER_ACCOUNT } from '../auth/owner-account';
import type { AuditService } from '../audit/audit.service';
import type { SessionStateService } from '../auth/session-state.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { OffboardingService } from './offboarding.service';

jest.mock('../employees/close-open-requests', () => ({
  closeOpenRequests: jest.fn().mockResolvedValue({ leave: 1, claims: 0 }),
  closedRequestsDetails: jest.requireActual<typeof import('../employees/close-open-requests')>('../employees/close-open-requests').closedRequestsDetails,
}));

const as = (role: JwtPayload['role']) => ({ sub: 'u1', orgId: 'o1', employeeId: 'e1', role }) as JwtPayload;

describe('OffboardingService.deactivateExpiredExits', () => {
  type Row = { id: string; userId: string; orgId?: string; firstName?: string; lastName?: string; managerId?: string | null; endDate?: Date };
  function setupExits(due: { id: string }[], allowed: Row[], reportsOf: Record<string, { id: string; firstName: string; lastName: string }[]> = {}) {
    const rows = allowed.map((r) => ({ orgId: 'o1', firstName: r.id, lastName: 'L', managerId: null, endDate: new Date('2026-01-01'), org: { timezone: 'Asia/Kolkata' }, ...r }));
    const employee = {
      findMany: jest.fn(({ where }: { where: { managerId?: string } }): Promise<unknown[]> =>
        Promise.resolve(where.managerId ? reportsOf[where.managerId] ?? [] : [])),
      findFirst: jest.fn(({ where }: { where: { id: string; orgId: string } }) => {
        const p = rows.find((r) => r.id === where.id) ?? (where.id === 'boss' && where.orgId === 'o1' ? { id: 'boss', firstName: 'Big', lastName: 'Boss', isActive: true, managerId: null } : null);
        return Promise.resolve(p && { isActive: true, ...p });
      }),
      updateMany: jest.fn(),
    };
    employee.findMany.mockResolvedValueOnce(due.map((d) => ({ endDate: new Date('2026-01-01'), org: { timezone: 'Asia/Kolkata' }, ...d }))).mockResolvedValueOnce(rows);
    const user = { updateMany: jest.fn() };
    const invalidate = jest.fn();
    const audit = { log: jest.fn() };
    const department = { updateMany: jest.fn() };
    const prisma = { employee, user, department, $executeRaw: jest.fn(), $queryRaw: jest.fn(), $transaction: jest.fn() };
    prisma.$transaction.mockImplementation((work: (tx: typeof prisma) => Promise<unknown>) => work(prisma));
    const service = new OffboardingService(prisma as unknown as PrismaService, { invalidate } as unknown as SessionStateService, audit as unknown as AuditService);
    return { service, employee, user, invalidate, audit, prisma };
  }
  const movedTo = (employee: ReturnType<typeof setupExits>['employee']) =>
    (employee.updateMany.mock.calls as [{ where: { id: { in: string[] } }; data: { managerId?: string | null; isActive?: boolean } }][])
      .filter(([a]) => 'managerId' in a.data).map(([a]) => [a.where.id.in, a.data.managerId]);
  const notOwner = expect.objectContaining({ NOT: { user: OWNER_ACCOUNT } }) as object;

  it('leaves the platform owner out when it looks for exits and again when it deactivates', async () => {
    const { service, employee, user, invalidate, prisma } = setupExits([{ id: 'e1' }, { id: 'owner' }], [{ id: 'e1', userId: 'u1' }]);
    await expect(service.deactivateExpiredExits()).resolves.toBe(1);
    expect(employee.findMany).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: notOwner }));
    expect(employee.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: notOwner }));
    expect(employee.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['e1'] } }, data: { isActive: false } });
    expect(user.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['u1'] } }, data: { isActive: false, tokenVersion: { increment: 1 } } });
    expect(prisma.department.updateMany).toHaveBeenCalledWith({ where: { orgId: 'o1', headId: { in: ['e1'] } }, data: { headId: null } });
    expect(invalidate).toHaveBeenCalledWith('u1');
  });

  it('locks the rows and switches off only exits still due inside the transaction', async () => {
    // e2's exit was cancelled after the job looked: the locked re-read no longer returns it.
    const { service, employee, prisma, user } = setupExits([{ id: 'e1' }, { id: 'e2' }], [{ id: 'e1', userId: 'u1' }]);
    await expect(service.deactivateExpiredExits()).resolves.toBe(1);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(employee.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
      where: expect.objectContaining({ id: { in: ['e1', 'e2'] }, isActive: true, exitReason: { not: null }, endDate: { not: null } }) as object,
    }));
    expect(employee.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['e1'] } }, data: { isActive: false } });
    expect(user.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['u1'] } }, data: { isActive: false, tokenVersion: { increment: 1 } } });
  });

  it('skips someone whose exit was moved to a later day meanwhile', async () => {
    const { service, employee, user, invalidate } = setupExits([{ id: 'e1' }], [{ id: 'e1', userId: 'u1', endDate: new Date('2099-01-01') }]);
    await expect(service.deactivateExpiredExits()).resolves.toBe(0);
    expect(employee.updateMany).not.toHaveBeenCalled();
    expect(user.updateMany).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('closes their requests up to the exit\'s last day', async () => {
    const { closeOpenRequests } = jest.requireMock<{ closeOpenRequests: jest.Mock }>('../employees/close-open-requests');
    closeOpenRequests.mockClear();
    const { service } = setupExits([{ id: 'e1' }], [{ id: 'e1', userId: 'u1' }]);
    await service.deactivateExpiredExits();
    expect(closeOpenRequests).toHaveBeenCalledWith(expect.anything(), 'o1', ['e1'], 'system', '2026-01-01');
  });

  it('changes nothing when nobody is due', async () => {
    const { service, employee } = setupExits([], []);
    await expect(service.deactivateExpiredExits()).resolves.toBe(0);
    expect(employee.updateMany).not.toHaveBeenCalled();
  });

  it('moves the reports of someone leaving to their own manager, in the same transaction, logged as the scheduled job', async () => {
    const { service, employee, audit, prisma } = setupExits([{ id: 'm1' }], [{ id: 'm1', userId: 'u1', managerId: 'boss' }], {
      m1: [{ id: 'r1', firstName: 'R', lastName: 'One' }],
    });
    await expect(service.deactivateExpiredExits()).resolves.toBe(1);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(movedTo(employee)).toEqual([[['r1'], 'boss']]);
    expect(employee.updateMany).toHaveBeenLastCalledWith({ where: { id: { in: ['m1'] } }, data: { isActive: false } });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ sub: 'system', orgId: 'o1' }), expect.objectContaining({
      action: 'employee.manager_changed', details: 'Automatically, because m1 L left. Reports to Big Boss: R One',
    }));
  });

  it('leaves the reports without a manager when their manager\'s manager leaves the same night', async () => {
    const { service, employee } = setupExits([{ id: 'm1' }, { id: 'boss' }], [{ id: 'm1', userId: 'u1', managerId: 'boss' }, { id: 'boss', userId: 'u2' }], {
      m1: [{ id: 'r1', firstName: 'R', lastName: 'One' }],
    });
    await expect(service.deactivateExpiredExits()).resolves.toBe(2);
    expect(movedTo(employee)).toEqual([[['r1'], null]]);
  });

  it('leaves them without a manager when the leaver had none', async () => {
    const { service, employee } = setupExits([{ id: 'm1' }], [{ id: 'm1', userId: 'u1' }], { m1: [{ id: 'r1', firstName: 'R', lastName: 'One' }] });
    await service.deactivateExpiredExits();
    expect(movedTo(employee)).toEqual([[['r1'], null]]);
  });
});

describe('OffboardingService.initiateOffboarding', () => {
  function setupExit(updated = 1) {
    const found = { id: 'e2', exitReason: null, startDate: new Date('2026-12-10'), firstName: 'K', lastName: 'H', org: { timezone: 'Asia/Kolkata' } };
    const employee = { findFirst: jest.fn().mockResolvedValue(found), updateMany: jest.fn().mockResolvedValue({ count: updated }) };
    const exitChecklist = { deleteMany: jest.fn() };
    const asset = { findMany: jest.fn().mockResolvedValue([{ id: 'a1', tag: 'LT-1', name: 'Laptop', category: 'LAPTOP' }]) };
    const prisma = { employee, exitChecklist, asset, $transaction: jest.fn((work: (tx: object) => unknown) => work({ employee, exitChecklist })) };
    const audit = { log: jest.fn() };
    return { service: new OffboardingService(prisma as unknown as PrismaService, {} as SessionStateService, audit as unknown as AuditService), employee, exitChecklist, asset };
  }

  it('refuses a last day before the day they joined', async () => {
    const { service, employee } = setupExit();
    await expect(service.initiateOffboarding({ employeeId: 'e2', lastWorkingDay: '2026-12-09' }, as('HR_ADMIN'))).rejects.toThrow('before the day they joined');
    expect(employee.updateMany).not.toHaveBeenCalled();
  });

  it('writes the exit only while none is set, and lists the assets to collect', async () => {
    const { service, employee, asset } = setupExit();
    const result = await service.initiateOffboarding({ employeeId: 'e2', lastWorkingDay: '2099-01-01' }, as('HR_ADMIN'));
    expect(employee.updateMany).toHaveBeenCalledWith({
      where: { id: 'e2', orgId: 'o1', isActive: true, exitReason: null },
      data: { endDate: new Date('2099-01-01'), exitReason: 'Resignation' },
    });
    expect(asset.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { orgId: 'o1', assignedToId: 'e2', status: 'ASSIGNED' } }));
    expect(result.assets).toEqual([{ id: 'a1', tag: 'LT-1', name: 'Laptop', category: 'LAPTOP' }]);
  });

  it('refuses the second of two exits started at once, keeping the first one\'s ticks', async () => {
    const { service, exitChecklist } = setupExit(0);
    await expect(service.initiateOffboarding({ employeeId: 'e2', lastWorkingDay: '2099-01-01' }, as('HR_ADMIN'))).rejects.toThrow('already being offboarded');
    expect(exitChecklist.deleteMany).not.toHaveBeenCalled();
  });
});

describe('OffboardingService.cancelOffboarding', () => {
  function setupCancel(found: object | null, updated = 1) {
    const employee = { findFirst: jest.fn().mockResolvedValue(found), updateMany: jest.fn().mockResolvedValue({ count: updated }) };
    const exitChecklist = { deleteMany: jest.fn() };
    const prisma = { employee, exitChecklist, $transaction: jest.fn((work: (tx: object) => unknown) => work({ employee, exitChecklist })) };
    const audit = { log: jest.fn() };
    return { service: new OffboardingService(prisma as unknown as PrismaService, {} as SessionStateService, audit as unknown as AuditService), employee, exitChecklist, audit };
  }
  const exit = { id: 'e2', firstName: 'K', lastName: 'H', endDate: new Date('2027-01-31'), exitReason: 'Resignation' };

  it('clears the exit and its checklist, and logs it', async () => {
    const { service, employee, exitChecklist, audit } = setupCancel(exit);
    await expect(service.cancelOffboarding('e2', as('HR_ADMIN'))).resolves.toEqual({ success: true });
    expect(employee.updateMany).toHaveBeenCalledWith({
      where: { id: 'e2', orgId: 'o1', isActive: true, exitReason: { not: null } }, data: { exitReason: null, endDate: null },
    });
    expect(exitChecklist.deleteMany).toHaveBeenCalledWith({ where: { employeeId: 'e2' } });
    expect(audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'employee.offboarding_cancelled' }));
  });

  it('finds nothing for someone out of reach or not leaving, and refuses employees', async () => {
    await expect(setupCancel(null).service.cancelOffboarding('e2', as('HR_ADMIN'))).rejects.toThrow(/No scheduled exit/);
    await expect(setupCancel(exit).service.cancelOffboarding('e2', as('EMPLOYEE'))).rejects.toThrow();
  });

  it('lets only HR withdraw an exit, telling a manager to ask HR', async () => {
    const { service, employee } = setupCancel(exit);
    await expect(service.cancelOffboarding('e2', as('MANAGER'))).rejects.toThrow(/Only HR can withdraw/);
    expect(employee.updateMany).not.toHaveBeenCalled();
    await expect(setupCancel(exit).service.cancelOffboarding('e2', as('SUPER_ADMIN'))).resolves.toEqual({ success: true });
  });
});
