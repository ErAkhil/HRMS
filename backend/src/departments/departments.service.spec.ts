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
    const service = new DepartmentsService({ department, employee } as unknown as PrismaService, { log: jest.fn() } as never);
    return { service, department, employee };
  }

  it('can be edited while its head has left, but not given another head who has', async () => {
    const { service, department } = setup();
    await service.update('d1', { description: 'New', headId: 'left' }, user, 'ip');
    expect(department.update).toHaveBeenCalledTimes(1);
    await expect(service.update('d1', { headId: 'other' }, user, 'ip')).rejects.toThrow('Selected head employee not found');
    expect(department.update).toHaveBeenCalledTimes(1);
  });
});
