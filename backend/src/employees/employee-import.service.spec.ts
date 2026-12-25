import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { UserRole } from '@prisma/client';
import { ImportEmployeesDto } from './dto/import-employees.dto';
import { MAX_IMPORT_ROWS, type ImportRow } from './employee-import.logic';
import { setup, type Setup } from './employees.mock-spec';

type Created = { data: { email?: string; orgId: string; employeeCode: string; managerId: string | null; departmentId?: string | null } };

const ROWS: ImportRow[] = [
  { firstName: 'R', email: 'r@new.com', managerEmail: 'B@new.com', department: 'Ops', joinDate: '2026-01-05' },
  { firstName: 'B', email: 'b@new.com', managerEmail: 'm1@x.com', department: 'sales', role: 'manager', annualSalary: '90000' },
];

const commit = (s: Setup, rows = ROWS, role: UserRole = 'HR_ADMIN', orgId?: string) =>
  s.imports.commit({ rows, orgId }, s.as(role), '1.2.3.4');
const createdEmployees = (s: Setup) => (s.tx.employee.create.mock.calls as unknown as [Created][]).map(([args]) => args.data);

describe('EmployeeImportService.commit', () => {
  it("fills a blank join date with the company's today, not UTC's", async () => {
    jest.useFakeTimers({ now: new Date('2026-12-31T20:00:00Z'), doNotFake: ['nextTick', 'setImmediate'] });
    try {
      const s = setup();
      s.tx.organization.findUnique.mockResolvedValue({ timezone: 'Asia/Kolkata' });
      s.tx.$queryRaw.mockResolvedValue([{ highest: 7 }]);
      await commit(s);
      const b = (s.tx.employee.create.mock.calls as unknown as [{ data: { email: string; startDate: Date } }][]).find(([x]) => x.data.email === 'b@new.com');
      expect(b?.[0].data.startDate).toEqual(new Date('2027-01-01T00:00:00Z'));
    } finally {
      jest.useRealTimers();
    }
  });

  it('creates everyone in one transaction, managers first, with the next codes and new departments', async () => {
    const s = setup();
    s.tx.$queryRaw.mockResolvedValue([{ highest: 7 }]);
    await expect(commit(s)).resolves.toEqual({ created: 2, departmentsCreated: 1, needInvitation: 2, userIds: ['newuser1', 'newuser2'], seatWarning: null });
    expect(s.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(s.tx.department.create).toHaveBeenCalledWith({ data: { name: 'Ops', orgId: 'o1' }, select: { id: true } });
    expect(createdEmployees(s)).toEqual([
      expect.objectContaining({ email: 'b@new.com', orgId: 'o1', employeeCode: 'EMP-0008', managerId: 'm1', departmentId: 'd1' }),
      expect.objectContaining({ email: 'r@new.com', orgId: 'o1', employeeCode: 'EMP-0009', managerId: 'new1', departmentId: 'dep-Ops' }),
    ]);
    const users = (s.tx.user.create.mock.calls as [{ data: { role: string; mustChangePassword: boolean; passwordHash: string } }][]).map(([a]) => a.data);
    expect(users.map((u) => [u.role, u.mustChangePassword])).toEqual([['MANAGER', true], ['EMPLOYEE', true]]);
    expect(s.audit.log).toHaveBeenCalledTimes(1);
    expect(s.audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      action: 'employee.imported', details: 'Imported 2 employees from a file; created 1 departments',
    }));
  });

  it('creates nobody when any row has an error, checked again on the server', async () => {
    const s = setup();
    s.tx.user.findMany.mockResolvedValue([{ email: 'r@new.com' }]);
    await expect(commit(s)).rejects.toThrow(new BadRequestException('1 of 2 rows have errors. Check the file again and fix them'));
    expect(s.tx.user.create).not.toHaveBeenCalled();
    expect(s.tx.department.create).not.toHaveBeenCalled();
    expect(s.audit.log).not.toHaveBeenCalled();
  });

  it('passes a failure halfway through on, so the transaction rolls everything back', async () => {
    const s = setup();
    s.tx.employee.create.mockResolvedValueOnce({ id: 'new1', userId: 'newuser1', salary: 1 }).mockRejectedValueOnce(new Error('insert failed'));
    await expect(commit(s)).rejects.toThrow('insert failed');
    expect(s.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(s.audit.log).not.toHaveBeenCalled();
  });

  it('refuses an HR admin importing into another company', async () => {
    const s = setup();
    await expect(commit(s, ROWS, 'HR_ADMIN', 'o2')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.imports.preview({ rows: ROWS, orgId: 'o2' }, s.as('HR_ADMIN'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(s.tx.user.create).not.toHaveBeenCalled();
  });

  it('lets a super admin set up another company only while it has no active admin, and says so in the log', async () => {
    const s = setup();
    s.tx.user.count.mockResolvedValueOnce(1);
    await expect(commit(s, ROWS.slice(1, 2).map((r) => ({ ...r, managerEmail: '' })), 'SUPER_ADMIN', 'o2')).rejects.toBeInstanceOf(ConflictException);
    expect(s.tx.user.create).not.toHaveBeenCalled();

    await commit(s, [{ firstName: 'Z', email: 'z@new.com', role: 'HR_ADMIN' }], 'SUPER_ADMIN', 'o2');
    expect(createdEmployees(s)).toEqual([expect.objectContaining({ orgId: 'o2' })]);
    expect(s.tx.user.count).toHaveBeenCalledWith({ where: expect.objectContaining({ orgId: 'o2', isActive: true }) as unknown });
    expect(s.audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ details: expect.stringContaining('into company o2, which had no admin') as unknown }));
  });

  it('only looks for managers among active people of the target company', async () => {
    const s = setup();
    await expect(commit(s, [{ firstName: 'Q', email: 'q@new.com', managerEmail: 'x1@x.com' }])).rejects.toBeInstanceOf(BadRequestException);
    await expect(commit(s, [{ firstName: 'Q', email: 'q@new.com', managerEmail: 'gone@x.com' }])).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('EmployeeImportService.preview', () => {
  it('reports each row without writing anything', async () => {
    const s = setup();
    const result = await s.imports.preview({ rows: [...ROWS, { firstName: '', email: 'bad' }] }, s.as('HR_ADMIN'));
    expect(result.summary).toEqual({ rows: 3, valid: 2, invalid: 1, newDepartments: 1 });
    expect(result.newDepartments).toEqual(['Ops']);
    expect(result.results[2]).toMatchObject({ line: 4, ok: false });
    expect(s.prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('ImportEmployeesDto', () => {
  it.each([
    [{ rows: [] }],
    [{ rows: Array.from({ length: MAX_IMPORT_ROWS + 1 }, () => ({ email: 'a@x.com' })) }],
    [{ rows: [{ email: 5 }] }],
    [{ rows: [{ email: 'a@x.com', salary: '1' }] }],
  ])('refuses %#', async (body) => {
    expect(await validate(plainToInstance(ImportEmployeesDto, body), { whitelist: true, forbidNonWhitelisted: true })).not.toHaveLength(0);
  });
});
