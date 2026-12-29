import { BadRequestException, ConflictException, ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Prisma, type UserRole } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AssignManagerDto, MAX_BULK_MANAGER } from './dto/assign-manager.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import { EmployeesController } from './employees.controller';
import { setup, type Setup } from './employees.mock-spec';

const duplicate = () => new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'test' });

describe('EmployeesService.create', () => {
  it('stops an HR admin from creating a super admin', async () => {
    const { create, prisma } = setup();
    await expect(create('HR_ADMIN', { role: 'SUPER_ADMIN' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['HR_ADMIN', 'HR_ADMIN'],
    ['HR_ADMIN', undefined],
    ['SUPER_ADMIN', 'SUPER_ADMIN'],
  ] as const)('lets %s create %s', async (by, role) => {
    const { create, tx } = setup();
    await create(by, { role });
    expect(tx.user.create).toHaveBeenCalledWith({ data: expect.objectContaining({ role: role ?? 'EMPLOYEE' }) as unknown });
  });

  it('writes the user and employee in one transaction and passes on a failure', async () => {
    const { create, prisma, tx } = setup();
    tx.employee.create.mockRejectedValue(new Error('insert failed'));
    await expect(create('HR_ADMIN')).rejects.toThrow('insert failed');
    expect(tx.user.create).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('retries the whole transaction with the next code after a collision', async () => {
    const { create, prisma, tx } = setup();
    tx.$queryRaw.mockResolvedValueOnce([{ highest: null }]).mockResolvedValueOnce([{ highest: 1 }]);
    tx.employee.create.mockRejectedValueOnce(duplicate());
    await create('HR_ADMIN');
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(tx.employee.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ employeeCode: 'EMP-0002' }) as unknown,
    });
  });

  it('gives up with a conflict when codes keep colliding', async () => {
    const { create, prisma, tx } = setup();
    tx.employee.create.mockRejectedValue(duplicate());
    await expect(create('HR_ADMIN')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).toHaveBeenCalledTimes(3);
  });

  it('reports a taken email when another request claims it first', async () => {
    const { create, prisma, tx } = setup();
    prisma.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'other' });
    tx.user.create.mockRejectedValue(duplicate());
    await expect(create('HR_ADMIN')).rejects.toThrow('A user with this email already exists');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('only accepts a department from the same organization', async () => {
    const { create, prisma, tx } = setup();
    await expect(create('SUPER_ADMIN', { departmentId: 'other-org' })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    await create('HR_ADMIN', { departmentId: 'd1' });
    expect(tx.employee.create).toHaveBeenCalledWith({ data: expect.objectContaining({ departmentId: 'd1' }) as unknown });
  });
});

describe('tax ids and office', () => {
  const base = { firstName: 'A', lastName: 'B', title: 'T', salary: 1 };

  it('saves PAN, UAN, ESI number and an office of the same company', async () => {
    const { accounts, prisma, as } = setup();
    await accounts.update('e1', { ...base, pan: 'ABCPE1234F', uan: '100123456789', esiNumber: '1234567890', officeLocationId: 'loc1' }, as('HR_ADMIN'));
    const [[{ data }]] = prisma.employee.update.mock.calls as [[{ data: object }]];
    expect(data).toMatchObject({ pan: 'ABCPE1234F', uan: '100123456789', esiNumber: '1234567890', officeLocationId: 'loc1' });
  });

  it("refuses another company's office and leaves the record alone", async () => {
    const { accounts, prisma, as } = setup();
    await expect(accounts.update('e1', { ...base, officeLocationId: 'loc-other' }, as('HR_ADMIN'))).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.employee.update).not.toHaveBeenCalled();
  });

  it('keeps tax ids that are left out', async () => {
    const { accounts, prisma, as } = setup();
    await accounts.update('e1', base, as('HR_ADMIN'));
    const [[{ data }]] = prisma.employee.update.mock.calls as [[{ data: object }]];
    expect(data).not.toHaveProperty('pan');
    expect(data).not.toHaveProperty('officeLocationId');
  });

  it('checks the formats, upper-cases PAN and treats blank as clear', async () => {
    const check = async (fields: object) => {
      const dto = plainToInstance(UpdateEmployeeDto, { ...base, ...fields });
      return { dto, errors: (await validate(dto)).map((e) => e.property) };
    };
    expect((await check({ pan: 'abcpe1234f' })).dto.pan).toBe('ABCPE1234F');
    expect((await check({ pan: 'ABC1234' })).errors).toContain('pan');
    expect((await check({ uan: '12345' })).errors).toContain('uan');
    expect((await check({ esiNumber: '12ab' })).errors).toContain('esiNumber');
    const blank = await check({ pan: '  ', uan: '' });
    expect(blank.dto.pan).toBeNull();
    expect(blank.errors).toEqual([]);
  });
});

describe('EmployeesService.update', () => {
  it('only accepts a department from the same organization', async () => {
    const { update, prisma } = setup();
    await expect(update('other-org')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.employee.update).not.toHaveBeenCalled();
    await update('d1');
    await update();
    expect(prisma.employee.update).toHaveBeenCalledTimes(2);
  });
});

describe('the owner account', () => {
  const owned = () => {
    const s = setup();
    const user = { role: 'SUPER_ADMIN', email: 'admin@monja.com', isActive: true };
    s.prisma.employee.findFirst.mockResolvedValue({ id: 'e1', salary: 1, startDate: new Date('2026-01-01'), user });
    return s;
  };

  it('cannot be edited, locked out or deactivated by another super admin', async () => {
    const { accounts, as, prisma } = owned();
    const other = as('SUPER_ADMIN');
    await expect(accounts.update('e1', { firstName: 'X', lastName: 'Y', title: 'T', salary: 1 }, other)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(accounts.resetPassword('e1', other)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(accounts.deactivate('e1', other)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.employee.update).not.toHaveBeenCalled();
  });

  it('can still edit its own profile', async () => {
    const { accounts, as, prisma } = owned();
    await accounts.update('e1', { firstName: 'X', lastName: 'Y', title: 'T', salary: 1 }, { ...as('SUPER_ADMIN'), employeeId: 'e1' });
    expect(prisma.employee.update).toHaveBeenCalledTimes(1);
  });
});

describe('setting a manager', () => {
  const edit = (s: Setup, managerId: string | null | undefined, id = 'e1') =>
    s.accounts.update(id, { firstName: 'A', lastName: 'B', title: 'T', salary: 1, managerId }, s.as('HR_ADMIN'), '1.2.3.4');
  const written = (s: Setup) =>
    (s.prisma.employee.update.mock.calls as [{ data: Record<string, unknown> }][]).at(-1)![0].data;

  it('saves a colleague from the same company and records it in the audit log', async () => {
    const s = setup();
    await edit(s, 'm1');
    expect(written(s)).toMatchObject({ managerId: 'm1' });
    expect(s.tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(s.audit.log).toHaveBeenCalledWith(expect.objectContaining({ orgId: 'o1' }), expect.objectContaining({
      action: 'employee.manager_changed', details: 'Reports to m1 L (was no manager)', ipAddress: '1.2.3.4',
    }));
  });

  it('refuses a manager from another company as not found, writing nothing', async () => {
    const s = setup();
    await expect(edit(s, 'x1')).rejects.toThrow(new BadRequestException('Manager not found in your organization'));
    expect(s.prisma.employee.update).not.toHaveBeenCalled();
    expect(s.audit.log).not.toHaveBeenCalled();
  });

  it.each([['e1', /themselves/], ['gone', /active/]])('refuses %s', async (managerId, message) => {
    const s = setup();
    await expect(edit(s, managerId)).rejects.toThrow(message);
    expect(s.prisma.employee.update).not.toHaveBeenCalled();
  });

  it('refuses a loop', async () => {
    const s = setup();
    s.table.m1.managerId = 'e1';
    await expect(edit(s, 'm1')).rejects.toThrow(/loop/);
    expect(s.prisma.employee.update).not.toHaveBeenCalled();
  });

  it('clears the manager with null', async () => {
    const s = setup();
    Object.assign(s.table.e1, { managerId: 'm1', manager: s.table.m1 });
    await edit(s, null);
    expect(written(s)).toMatchObject({ managerId: null });
    expect(s.audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ details: 'Reports to no manager (was m1 L)' }));
  });

  it('leaves the manager alone when it is left out or unchanged, even if that manager has since left', async () => {
    const s = setup();
    await edit(s, undefined);
    expect(written(s)).not.toHaveProperty('managerId');
    s.table.e1.managerId = 'gone';
    await edit(s, 'gone');
    expect(written(s)).not.toHaveProperty('managerId');
    expect(s.audit.log).not.toHaveBeenCalled();
  });

  it('checks the manager of a new hire inside the transaction', async () => {
    const s = setup();
    await expect(s.create('HR_ADMIN', { managerId: 'x1' })).rejects.toBeInstanceOf(BadRequestException);
    expect(s.tx.user.create).not.toHaveBeenCalled();
    await s.create('HR_ADMIN', { managerId: 'm1' });
    expect(s.tx.employee.create).toHaveBeenCalledWith({ data: expect.objectContaining({ managerId: 'm1' }) as unknown });
    expect(s.audit.log).toHaveBeenCalledTimes(1);
  });

  it('is only for HR and super admins: a manager cannot reassign people', () => {
    const guard = new RolesGuard(new Reflector());
    const call = (handler: keyof EmployeesController, role: UserRole) => guard.canActivate({
      getHandler: () => Object.getOwnPropertyDescriptor(EmployeesController.prototype, handler)?.value as object,
      getClass: () => EmployeesController,
      switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
    } as unknown as ExecutionContext);
    for (const handler of ['create', 'update', 'assignManager'] as const) {
      for (const role of ['MANAGER', 'EMPLOYEE'] as const) expect(() => call(handler, role)).toThrow(ForbiddenException);
      for (const role of ['HR_ADMIN', 'SUPER_ADMIN'] as const) expect(call(handler, role)).toBe(true);
    }
  });

  it.each([
    [{ employeeIds: [], managerId: 'm1' }],
    [{ employeeIds: Array.from({ length: MAX_BULK_MANAGER + 1 }, (_, i) => `e${i}`), managerId: 'm1' }],
    [{ employeeIds: ['e1', 'e1'], managerId: 'm1' }],
    [{ employeeIds: ['e1'] }],
    [{ employeeIds: ['e1'], managerId: 5 }],
  ])('bulk refuses %j', async (body) => {
    expect(await validate(plainToInstance(AssignManagerDto, body))).not.toHaveLength(0);
  });

  it('bulk accepts null to clear', async () => {
    expect(await validate(plainToInstance(AssignManagerDto, { employeeIds: ['e1'], managerId: null }))).toHaveLength(0);
  });
});
