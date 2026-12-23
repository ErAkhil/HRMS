import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { manageableEmployees } from '../attendance/attendance-scope';
import { OWNER_ACCOUNT } from '../auth/owner-account';
import type { AuditService } from '../audit/audit.service';
import type { SessionStateService } from '../auth/session-state.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { OnboardingService } from './onboarding.service';

const as = (role: JwtPayload['role']) => ({ sub: 'u1', orgId: 'o1', employeeId: 'e1', role }) as JwtPayload;
const tasks = (...done: number[]) => [1, 2, 3].map((id) => ({ id, title: `Task ${id}`, done: done.includes(id) }));

function setup(found: { id: string } | null, stored: unknown = []) {
  const calls: string[] = [];
  const employee = { findFirst: jest.fn().mockResolvedValue(found), findMany: jest.fn().mockResolvedValue([]) };
  const tx = {
    employee,
    onboardingRecord: {
      create: jest.fn(() => { calls.push('create'); return Promise.resolve({}); }),
      update: jest.fn(() => { calls.push('update'); return Promise.resolve({}); }),
    },
    $queryRaw: jest.fn((sql: TemplateStringsArray) => {
      calls.push(sql.join('?').includes('FOR UPDATE') ? 'lock' : 'read');
      return Promise.resolve([{ tasks: stored }]);
    }),
  };
  const record = { findFirst: jest.fn().mockResolvedValue(found), findMany: jest.fn() };
  const prisma = { onboardingRecord: record, employee, $transaction: (run: (t: typeof tx) => unknown) => run(tx) };
  const service = new OnboardingService(prisma as unknown as PrismaService, {} as SessionStateService, {} as AuditService);
  return { service, record, employee, tx, calls };
}

describe('OnboardingService.toggleTask', () => {
  it('ticks a task on top of what the locked row holds', async () => {
    const { service, tx, calls } = setup({ id: 'r1' }, tasks(1, 2));
    await expect(service.toggleTask('r1', 3, true, as('HR_ADMIN'))).resolves.toMatchObject({ id: 'r1', tasks: tasks(1, 2, 3), progress: 100 });
    expect(calls).toEqual(['lock', 'update']);
    expect(tx.onboardingRecord.update).toHaveBeenCalledWith({ where: { id: 'r1' }, data: { tasks: tasks(1, 2, 3), status: 'COMPLETED' } });
  });

  it.each(['MANAGER', 'HR_ADMIN'] as const)('limits a %s to the people they manage', async (role) => {
    const { service, record, calls } = setup(null);
    await expect(service.toggleTask('r1', 1, true, as(role))).rejects.toBeInstanceOf(NotFoundException);
    expect(record.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'r1', employee: manageableEmployees(as(role)) } }));
    expect(calls).toEqual([]);
  });

  it('refuses employees and unknown tasks', async () => {
    const { service, calls } = setup({ id: 'r1' }, tasks());
    await expect(service.toggleTask('r1', 1, true, as('EMPLOYEE'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.toggleTask('r1', 99, true, as('HR_ADMIN'))).rejects.toBeInstanceOf(NotFoundException);
    expect(calls).toEqual(['lock']);
  });
});

describe('OnboardingService.start', () => {
  const dto = { employeeId: 'e2', startDate: '2026-12-01' };
  const available = { isActive: true, onboardings: { none: { status: { in: ['IN_PROGRESS', 'NOT_STARTED'] } } } };

  it.each([
    ['MANAGER', { orgId: 'o1', managerId: 'e1' }],
    ['HR_ADMIN', { orgId: 'o1' }],
  ] as const)('lets a %s onboard only active people they manage who have no open checklist', async (role, scope) => {
    const { service, employee, tx } = setup(null);
    await expect(service.start(dto, as(role))).rejects.toBeInstanceOf(NotFoundException);
    expect(employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { AND: [{ ...scope, ...available }, { id: 'e2' }] } }));
    expect(tx.onboardingRecord.create).not.toHaveBeenCalled();
    await service.getAvailableEmployees(as(role));
    expect(employee.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { ...scope, ...available } }));
  });

  it('locks the person, then creates a fresh checklist', async () => {
    const { service, calls } = setup({ id: 'e2' });
    await expect(service.start(dto, as('HR_ADMIN'))).resolves.toEqual({ success: true });
    expect(calls).toEqual(['lock', 'create']);
  });

  it('gives employees nothing', async () => {
    const { service, employee } = setup({ id: 'e2' });
    await expect(service.start(dto, as('EMPLOYEE'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.getAvailableEmployees(as('EMPLOYEE'))).resolves.toEqual([]);
    expect(employee.findMany).not.toHaveBeenCalled();
  });
});

describe('OnboardingService.getRecords', () => {
  it('shows managers every record but marks only their direct reports as editable', async () => {
    const { service, record } = setup(null);
    const row = (id: string) => ({
      id, status: 'IN_PROGRESS', dueDate: null, tasks: tasks(1),
      employee: { id: `emp-${id}`, firstName: 'A', lastName: 'B', avatarUrl: null, title: 'Dev', startDate: new Date(), department: null },
    });
    record.findMany.mockResolvedValueOnce([row('mine'), row('other')]).mockResolvedValueOnce([{ id: 'mine' }]);
    const records = await service.getRecords(as('MANAGER'));
    expect(records.map((r) => [r.id, r.canEdit])).toEqual([['mine', true], ['other', false]]);
    const where = { employee: { orgId: 'o1', isActive: true }, status: { in: ['IN_PROGRESS', 'NOT_STARTED'] } };
    expect(record.findMany).toHaveBeenNthCalledWith(1, expect.objectContaining({ where }));
    expect(record.findMany).toHaveBeenNthCalledWith(2, { where: { AND: [where, { employee: { orgId: 'o1', managerId: 'e1' } }] }, select: { id: true } });
  });
});

describe('OnboardingService.deactivateExpiredExits', () => {
  type Row = { id: string; userId: string; orgId?: string; firstName?: string; lastName?: string; managerId?: string | null };
  function setupExits(due: { id: string }[], allowed: Row[], reportsOf: Record<string, { id: string; firstName: string; lastName: string }[]> = {}) {
    const rows = allowed.map((r) => ({ orgId: 'o1', firstName: r.id, lastName: 'L', managerId: null, ...r }));
    const employee = {
      findMany: jest.fn(({ where }: { where: { managerId?: string } }): Promise<unknown[]> =>
        Promise.resolve(where.managerId ? reportsOf[where.managerId] ?? [] : [])),
      findFirst: jest.fn(({ where }: { where: { id: string; orgId: string } }) => {
        const p = rows.find((r) => r.id === where.id) ?? (where.id === 'boss' && where.orgId === 'o1' ? { id: 'boss', firstName: 'Big', lastName: 'Boss', isActive: true, managerId: null } : null);
        return Promise.resolve(p && { isActive: true, ...p });
      }),
      updateMany: jest.fn(),
    };
    employee.findMany.mockResolvedValueOnce(due).mockResolvedValueOnce(rows);
    const user = { updateMany: jest.fn() };
    const invalidate = jest.fn();
    const audit = { log: jest.fn() };
    const department = { updateMany: jest.fn() };
    const prisma = { employee, user, department, $executeRaw: jest.fn(), $transaction: jest.fn() };
    prisma.$transaction.mockImplementation((work: (tx: typeof prisma) => Promise<unknown>) => work(prisma));
    const service = new OnboardingService(prisma as unknown as PrismaService, { invalidate } as unknown as SessionStateService, audit as unknown as AuditService);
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

describe('OnboardingService.initiateOffboarding', () => {
  function setupExit() {
    const employee = { findFirst: jest.fn().mockResolvedValue({ id: 'e2', exitReason: null, startDate: new Date('2026-12-10') }), update: jest.fn() };
    const prisma = { employee, exitChecklist: { deleteMany: jest.fn() }, $transaction: jest.fn() };
    return { service: new OnboardingService(prisma as unknown as PrismaService, {} as SessionStateService, {} as AuditService), employee };
  }

  it('refuses a last day before the day they joined', async () => {
    const { service, employee } = setupExit();
    await expect(service.initiateOffboarding({ employeeId: 'e2', lastWorkingDay: '2026-12-09' }, as('HR_ADMIN'))).rejects.toThrow('before the day they joined');
    expect(employee.update).not.toHaveBeenCalled();
    await service.initiateOffboarding({ employeeId: 'e2', lastWorkingDay: '2099-01-01' }, as('HR_ADMIN'));
    expect(employee.update).toHaveBeenCalledTimes(1);
  });
});

describe('OnboardingService.getStats', () => {
  it('leaves people who left out of the open checklists', async () => {
    const count = jest.fn().mockResolvedValue(0);
    const service = new OnboardingService({ onboardingRecord: { count } } as unknown as PrismaService, {} as SessionStateService, {} as AuditService);
    await service.getStats(as('HR_ADMIN'));
    const wheres = (count.mock.calls as [{ where: { employee: object } }][]).map(([a]) => a.where.employee);
    expect(wheres).toEqual([{ orgId: 'o1', isActive: true }, { orgId: 'o1' }, { orgId: 'o1', isActive: true }]);
  });
});
