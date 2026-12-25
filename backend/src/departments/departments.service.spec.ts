import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { DepartmentsService } from './departments.service';

const user = { sub: 'u1', orgId: 'o1', employeeId: null, role: 'HR_ADMIN' } as JwtPayload;
const person = (id: string) => ({ id, firstName: id, lastName: 'X', avatarUrl: null });

describe('DepartmentsService.getAll', () => {
  it('counts with the database and loads only the sample people', async () => {
    const findDepartments = jest.fn().mockResolvedValue([
      { id: 'd1', name: 'Eng', description: null, color: '#000000', headId: 'h1', createdAt: new Date('2026-01-01T00:00:00Z'),
        employees: [person('a'), person('b'), person('c'), person('d')], _count: { employees: 4321 } },
      { id: 'd2', name: 'Ops', description: 'x', color: '#111111', headId: null, createdAt: new Date('2026-01-02T00:00:00Z'),
        employees: [], _count: { employees: 0 } },
    ]);
    const findEmployees = jest.fn().mockResolvedValue([{ id: 'h1', firstName: 'H', lastName: 'Y', title: 'Lead', avatarUrl: null }]);
    const prisma = { department: { findMany: findDepartments }, employee: { findMany: findEmployees } } as unknown as PrismaService;

    const rows = await new DepartmentsService(prisma, {} as never).getAll(user);

    expect(findDepartments).toHaveBeenCalledWith({
      where: { orgId: 'o1' },
      include: {
        employees: {
          where: { isActive: true },
          select: { id: true, avatarUrl: true, firstName: true, lastName: true },
          orderBy: [{ firstName: 'asc' }, { id: 'asc' }],
          take: 4,
        },
        _count: { select: { employees: { where: { isActive: true } } } },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    expect(findEmployees).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['h1'] }, orgId: 'o1' } }));
    expect(rows).toEqual([
      { id: 'd1', name: 'Eng', description: null, color: '#000000', headId: 'h1', head: { id: 'h1', firstName: 'H', lastName: 'Y', title: 'Lead', avatarUrl: null },
        employeeCount: 4321, sampleEmployees: [person('a'), person('b'), person('c'), person('d')], createdAt: '2026-01-01T00:00:00.000Z' },
      { id: 'd2', name: 'Ops', description: 'x', color: '#111111', headId: null, head: null, employeeCount: 0, sampleEmployees: [], createdAt: '2026-01-02T00:00:00.000Z' },
    ]);
  });
});

describe('DepartmentsService.update', () => {
  function setup() {
    const department = {
      findFirst: jest.fn().mockResolvedValue({ id: 'd1', name: 'Eng', headId: 'left' }),
      update: jest.fn().mockResolvedValue({ id: 'd1', name: 'Eng' }),
    };
    const employee = { findFirst: jest.fn().mockResolvedValue(null) };
    const tx = { department, $executeRaw: jest.fn() };
    const prisma = { department, employee, $transaction: (work: (t: typeof tx) => unknown) => work(tx) };
    const service = new DepartmentsService(prisma as unknown as PrismaService, { log: jest.fn() } as never);
    return { service, department, employee, tx };
  }

  it('can be edited while its head has left, but not given another head who has', async () => {
    const { service, department } = setup();
    await service.update('d1', { description: 'New', headId: 'left' }, user, 'ip');
    expect(department.update).toHaveBeenCalledTimes(1);
    await expect(service.update('d1', { headId: 'other' }, user, 'ip')).rejects.toThrow('Selected head employee not found');
    expect(department.update).toHaveBeenCalledTimes(1);
  });

  it('refuses a rename to another department\'s name in any case, under the names lock', async () => {
    const { service, department, tx } = setup();
    department.findFirst.mockResolvedValueOnce({ id: 'd1', name: 'Eng', headId: null }).mockResolvedValueOnce({ name: 'Sales' });
    await expect(service.update('d1', { name: 'sales' }, user, 'ip')).rejects.toThrow('Department "Sales" already exists');
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(department.update).not.toHaveBeenCalled();
  });
});

describe('DepartmentsService.create', () => {
  it('refuses a name that exists in another case', async () => {
    const department = { findFirst: jest.fn().mockResolvedValue({ name: 'Engineering' }), create: jest.fn() };
    const tx = { department, $executeRaw: jest.fn() };
    const prisma = { department, employee: {}, $transaction: (work: (t: typeof tx) => unknown) => work(tx) };
    const service = new DepartmentsService(prisma as unknown as PrismaService, { log: jest.fn() } as never);
    await expect(service.create({ name: 'engineering' }, user, 'ip')).rejects.toThrow('already exists');
    expect(department.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { orgId: 'o1', name: { equals: 'engineering', mode: 'insensitive' } } }));
    expect(department.create).not.toHaveBeenCalled();
  });
});

describe('DepartmentsService.delete', () => {
  function setup(found: boolean, active: number, announcements: number) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue(found ? [{ name: 'Sales' }] : []),
      employee: { count: jest.fn().mockResolvedValue(active), updateMany: jest.fn() },
      announcement: { count: jest.fn().mockResolvedValue(announcements), updateMany: jest.fn() },
      department: { delete: jest.fn() },
    };
    const prisma = { $transaction: (work: (t: typeof tx) => unknown) => work(tx) };
    return { service: new DepartmentsService(prisma as unknown as PrismaService, { log: jest.fn() } as never), tx };
  }

  it('is refused while live announcements are aimed at it, counting only unexpired ones', async () => {
    const { service, tx } = setup(true, 0, 2);
    await expect(service.delete('d1', user, 'ip')).rejects.toThrow('2 announcements are aimed at it');
    expect(tx.announcement.count).toHaveBeenCalledWith({
      where: { orgId: 'o1', departmentId: 'd1', OR: [{ expiresAt: null }, { expiresAt: { gt: expect.any(Date) as unknown } }] },
    });
    expect(tx.department.delete).not.toHaveBeenCalled();
  });

  it('unlinks expired announcements in the same transaction', async () => {
    const { service, tx } = setup(true, 0, 0);
    await service.delete('d1', user, 'ip');
    expect(tx.announcement.updateMany).toHaveBeenCalledWith({
      where: { orgId: 'o1', departmentId: 'd1', expiresAt: { lte: expect.any(Date) as unknown } }, data: { departmentId: null },
    });
  });

  it('is refused while active people are in it, and 404s for another company', async () => {
    await expect(setup(true, 1, 0).service.delete('d1', user, 'ip')).rejects.toThrow('1 active employee assigned');
    await expect(setup(false, 0, 0).service.delete('d1', user, 'ip')).rejects.toThrow('Department not found');
  });

  it('locks the row, unlinks people who left and deletes it in one transaction', async () => {
    const { service, tx } = setup(true, 0, 0);
    await service.delete('d1', user, 'ip');
    expect((tx.$queryRaw.mock.calls[0] as [TemplateStringsArray])[0].join('?')).toContain('FOR UPDATE');
    expect(tx.employee.updateMany).toHaveBeenCalledWith({ where: { orgId: 'o1', departmentId: 'd1' }, data: { departmentId: null } });
    expect(tx.department.delete).toHaveBeenCalledWith({ where: { id: 'd1' } });
  });
});
