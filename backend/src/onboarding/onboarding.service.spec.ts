import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { manageableEmployees } from '../attendance/attendance-scope';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { OnboardingService } from './onboarding.service';

const as = (role: JwtPayload['role']) => ({ sub: 'u1', orgId: 'o1', employeeId: 'e1', role }) as JwtPayload;
const organization = { findUnique: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) };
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
  const prisma = { onboardingRecord: record, employee, organization, $transaction: (run: (t: typeof tx) => unknown) => run(tx) };
  const service = new OnboardingService(prisma as unknown as PrismaService);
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

describe('OnboardingService.getStats', () => {
  it('leaves people who left out of the open checklists', async () => {
    const count = jest.fn().mockResolvedValue(0);
    const service = new OnboardingService({ onboardingRecord: { count }, organization } as unknown as PrismaService);
    await service.getStats(as('HR_ADMIN'));
    const wheres = (count.mock.calls as [{ where: { employee: object } }][]).map(([a]) => a.where.employee);
    expect(wheres).toEqual([{ orgId: 'o1', isActive: true }, { orgId: 'o1' }, { orgId: 'o1', isActive: true }]);
  });

  it('counts the month and week on the company calendar, not the server clock', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-31T19:00:00Z') });
    const count = jest.fn().mockResolvedValue(0);
    const service = new OnboardingService({ onboardingRecord: { count }, organization } as unknown as PrismaService);
    await service.getStats(as('HR_ADMIN'));
    jest.useRealTimers();
    const [, completed, dueSoon] = count.mock.calls as [{ where: { updatedAt?: { gte: Date }; dueDate?: { gte: Date; lte: Date } } }][];
    expect(completed[0].where.updatedAt?.gte.toISOString()).toBe('2026-12-31T18:30:00.000Z');
    expect(dueSoon[0].where.dueDate).toEqual({ gte: new Date('2027-01-01'), lte: new Date('2027-01-08') });
  });
});
