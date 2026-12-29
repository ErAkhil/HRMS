import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { ListEmployeesDto } from './dto/list-employees.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import { nextEmployeeCode } from './employee-code';
import { setup } from './employees.mock-spec';

describe('nextEmployeeCode', () => {
  it.each([
    [null, 'EMP-0001'],
    [7, 'EMP-0008'],
    [9999, 'EMP-10000'],
  ])('highest %j -> %s', async (highest, expected) => {
    const $queryRaw = jest.fn().mockResolvedValue([{ highest }]);
    await expect(nextEmployeeCode({ $queryRaw }, 'o1')).resolves.toBe(expected);
    // The company is the only value passed to the query.
    expect($queryRaw).toHaveBeenCalledWith(expect.anything(), 'o1');
  });
});

describe('EmployeesService.findAll', () => {
  const person = { id: 'e1', firstName: 'A', startDate: new Date('2026-01-01'), salary: 5, department: null };
  const lastList = (prisma: ReturnType<typeof setup>['prisma']) =>
    (prisma.employee.findMany.mock.calls as [{ where: object; orderBy: object[]; skip: number; take: number }][]).at(-1)![0];

  it.each(['EMPLOYEE', 'MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'] as const)('gives a %s only active people of their own company', async (role) => {
    const { service, prisma, as } = setup();
    prisma.employee.findMany.mockResolvedValue([person]);
    prisma.employee.count.mockResolvedValue(61);
    const result = await service.findAll(as(role), { page: 3, search: 'a', departmentId: 'other-org' });
    expect(result).toMatchObject({ total: 61, page: 3, pageSize: 25, items: [{ id: 'e1', startDate: '2026-01-01T00:00:00.000Z' }] });
    expect(result.items[0]).not.toHaveProperty('salary');
    const { where, skip, take } = lastList(prisma);
    expect(where).toMatchObject({ orgId: 'o1', isActive: true, departmentId: 'other-org' });
    expect({ skip, take }).toEqual({ skip: 50, take: 25 });
    expect(prisma.employee.count).toHaveBeenCalledWith({ where });
  });

  it('needs every word of a search to match', async () => {
    const { service, prisma, as } = setup();
    await service.findAll(as('MANAGER'), { search: '  sarah  mit ' });
    const { where } = lastList(prisma) as { where: { AND: { OR: object[] }[] } };
    expect(where.AND.map((word) => word.OR[0])).toEqual(['sarah', 'mit'].map((contains) => ({ firstName: { contains, mode: 'insensitive' } })));
  });

  it.each(['name', 'newest'] as const)('sorted by %s ends with the id, so pages never overlap', async (sort) => {
    const { service, prisma, as } = setup();
    await service.findAll(as('MANAGER'), { sort });
    const { orderBy } = lastList(prisma);
    expect(orderBy.at(-1)).toEqual({ id: 'asc' });
    expect(orderBy[0]).toEqual(sort === 'newest' ? { startDate: 'desc' } : { firstName: 'asc' });
  });

  it.each([{ page: '0' }, { pageSize: '101' }, { sort: 'salary' }, { departmentId: ['a', 'b'] }])('refuses %j', async (query) => {
    expect(await validate(plainToInstance(ListEmployeesDto, query))).not.toHaveLength(0);
  });
});

describe('EmployeesService.getOverview', () => {
  it('counts everyone active in the company, largest department first', async () => {
    const { service, prisma, as } = setup();
    prisma.employee.groupBy.mockImplementation(({ by }: { by: string[] }) => Promise.resolve(by[0] === 'departmentId'
      ? [{ departmentId: null, _count: { _all: 2 } }, { departmentId: 'd1', _count: { _all: 40 } }]
      : [{ employmentType: 'Full-time', _count: { _all: 41 } }, { employmentType: 'Intern', _count: { _all: 1 } }]));
    prisma.department.findMany.mockResolvedValue([{ id: 'd1', name: 'Sales' }]);
    prisma.organization.findUniqueOrThrow.mockResolvedValue({ timezone: 'Asia/Kolkata', plan: 'PRO_PLUS' });
    prisma.employee.count.mockResolvedValueOnce(3).mockResolvedValueOnce(2).mockResolvedValueOnce(5);
    prisma.jobPosting.count.mockResolvedValue(4);
    await expect(service.getOverview(as('MANAGER'))).resolves.toEqual({
      total: 42,
      onLeaveToday: 3,
      joinedLast30Days: 2,
      inactive: 5,
      openPositions: 4,
      departments: [{ name: 'Sales', count: 40 }, { name: null, count: 2 }],
      employmentTypes: [{ name: 'Full-time', count: 41 }, { name: 'Intern', count: 1 }],
    });
    for (const [args] of prisma.employee.groupBy.mock.calls as [object][]) expect(args).toMatchObject({ where: { orgId: 'o1', isActive: true } });
    for (const [args] of prisma.employee.count.mock.calls as [object][]) expect(args).toMatchObject({ where: { orgId: 'o1' } });
    expect(prisma.jobPosting.count).toHaveBeenCalledWith({ where: { orgId: 'o1', isActive: true } });
  });

  it('gives no open positions on a plan without recruitment', async () => {
    const { service, prisma, as } = setup();
    prisma.employee.groupBy.mockResolvedValue([]);
    prisma.department.findMany.mockResolvedValue([]);
    prisma.organization.findUniqueOrThrow.mockResolvedValue({ timezone: 'Asia/Kolkata', plan: 'PRO' });
    prisma.employee.count.mockResolvedValue(0);
    await expect(service.getOverview(as('HR_ADMIN'))).resolves.toMatchObject({ openPositions: null });
    expect(prisma.jobPosting.count).not.toHaveBeenCalled();
  });
});

describe('salary', () => {
  const refuses = async (dto: typeof CreateEmployeeDto | typeof UpdateEmployeeDto, salary: unknown) =>
    (await validate(plainToInstance<object, object>(dto, { firstName: 'A', lastName: 'B', title: 'T', salary }))).some((e) => e.property === 'salary');

  it('may stay 0 on an update but not on a new hire', async () => {
    expect(await refuses(UpdateEmployeeDto, 0)).toBe(false);
    expect(await refuses(CreateEmployeeDto, 0)).toBe(true);
  });

  it('is never negative or missing', async () => {
    for (const salary of [-1, 'abc', undefined]) expect(await refuses(UpdateEmployeeDto, salary)).toBe(true);
  });
});

describe('EmployeesService.findOne', () => {
  it.each([['HR_ADMIN', 'SUPER_ADMIN'], ['SUPER_ADMIN', 'SUPER_ADMIN'], ['MANAGER', null], ['EMPLOYEE', null]] as const)(
    'shows a %s the login role as %s', async (viewer, role) => {
      const { prisma, service, as } = setup({ forEmployee: jest.fn().mockResolvedValue([]) });
      prisma.employee.findFirst.mockResolvedValue({ id: 'e1', managerId: null, startDate: new Date(), salary: 1, goals: [], user: { role: 'SUPER_ADMIN', email: 'a@x.com' } });
      await expect(service.findOne('e1', as(viewer))).resolves.toMatchObject({ role });
    });

  const hiddenPeople = [{ employee: { id: 'e1', managerId: 'm1' } }, { employee: { id: 'boss', managerId: null } }];
  const profile = { id: 'e1', managerId: 'boss', manager: { id: 'boss', firstName: 'B', lastName: 'S' }, startDate: new Date(), salary: 1, goals: [], user: { role: 'EMPLOYEE', email: 'a@x.com' } };

  it('is not found by a colleague when the person hid themselves from the directory', async () => {
    const { prisma, service, as } = setup({ forEmployee: jest.fn().mockResolvedValue([]) });
    prisma.user.findMany.mockResolvedValue(hiddenPeople);
    prisma.employee.findFirst.mockResolvedValue(profile);
    await expect(service.findOne('e1', { ...as('EMPLOYEE'), employeeId: 'x9' })).rejects.toThrow('Employee not found');
  });

  it('is still shown to HR and to their own manager, without naming a hidden manager to the manager', async () => {
    const hr = setup({ forEmployee: jest.fn().mockResolvedValue([]) });
    hr.prisma.employee.findFirst.mockResolvedValue(profile);
    await expect(hr.service.findOne('e1', hr.as('HR_ADMIN'))).resolves.toMatchObject({ id: 'e1', manager: { id: 'boss' } });
    const own = setup({ forEmployee: jest.fn().mockResolvedValue([]) });
    own.prisma.user.findMany.mockResolvedValue(hiddenPeople);
    own.prisma.employee.findFirst.mockResolvedValue({ ...profile, managerId: 'm1', manager: { id: 'boss', firstName: 'B', lastName: 'S' } });
    await expect(own.service.findOne('e1', { ...own.as('MANAGER'), employeeId: 'm1' })).resolves.toMatchObject({ id: 'e1', manager: null });
  });
});

describe('EmployeesService.findAll and hidden managers', () => {
  it("doesn't name a manager hidden from the viewer", async () => {
    const { prisma, service, as } = setup();
    prisma.user.findMany.mockResolvedValue([{ employee: { id: 'boss', managerId: null } }]);
    prisma.employee.findMany.mockResolvedValue([
      { id: 'e2', firstName: 'A', lastName: 'B', startDate: new Date(), department: null, manager: { id: 'boss', firstName: 'B', lastName: 'S' } },
      { id: 'e3', firstName: 'C', lastName: 'D', startDate: new Date(), department: null, manager: { id: 'm1', firstName: 'M', lastName: 'O' } },
    ]);
    const { items } = await service.findAll({ ...as('EMPLOYEE'), employeeId: 'e2' });
    expect(items.map((i) => i.manager?.id ?? null)).toEqual([null, 'm1']);
  });
});
