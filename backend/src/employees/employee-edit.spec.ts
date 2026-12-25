import 'reflect-metadata';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { setup } from './employees.mock-spec';

const hrSelf = { sub: 'me', orgId: 'o1', role: 'HR_ADMIN' as const, employeeId: 'e1' };

describe('editing a profile', () => {
  it('refuses HR raising their own salary while another admin could set it, and saves nothing', async () => {
    const s = setup();
    s.tx.user.count.mockResolvedValue(1);
    await expect(s.accounts.update('e1', { firstName: 'A', lastName: 'B', title: 'T', salary: 99_999_999 }, hrSelf as never))
      .rejects.toThrow(/You cannot change your own salary/);
    expect(s.tx.user.count).toHaveBeenCalledWith({
      where: { orgId: 'o1', isActive: true, role: { in: ['HR_ADMIN', 'SUPER_ADMIN'] }, id: { not: 'me' } },
    });
    expect(s.tx.employee.update).not.toHaveBeenCalled();
  });

  it("lets the company's only active admin set their own pay", async () => {
    const s = setup();
    s.tx.user.count.mockResolvedValue(0);
    await s.accounts.update('e1', { firstName: 'A', lastName: 'B', title: 'T', salary: 80_000 }, hrSelf as never);
    expect(s.tx.employee.update).toHaveBeenCalled();
  });

  it("refuses HR editing a super admin's record", async () => {
    const s = setup();
    s.table.e2.user.role = 'SUPER_ADMIN';
    await expect(s.accounts.update('e2', { firstName: 'A', lastName: 'B', title: 'T', salary: 5 }, s.as('HR_ADMIN'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.managers.assign({ employeeIds: ['e2'], managerId: 'top' }, s.as('HR_ADMIN'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses giving yourself a manager in a bulk change', async () => {
    const s = setup();
    await expect(s.managers.assign({ employeeIds: ['e1', 'e2'], managerId: 'top' }, hrSelf as never)).rejects.toThrow(/own manager/);
  });

  it('audits a salary change with old and new values', async () => {
    const s = setup();
    s.tx.employee.update.mockResolvedValueOnce({ id: 'e2', firstName: 'e2', lastName: 'L', salary: 7 });
    await s.accounts.update('e2', { firstName: 'A', lastName: 'B', title: 'T', salary: 7 }, s.as('HR_ADMIN'), 'ip');
    expect(s.audit.log).toHaveBeenCalledWith(expect.objectContaining({ sub: 'me' }), expect.objectContaining({
      action: 'employee.salary_changed', details: 'Annual salary 1.00 → 7.00',
    }));
  });

  it('stops someone heading the department they move out of', async () => {
    const s = setup();
    await s.update('d1');
    expect(s.tx.department.updateMany).toHaveBeenCalledWith({ where: { orgId: 'o1', headId: 'e1', id: { not: 'd1' } }, data: { headId: null } });
  });
});

describe('adding someone', () => {
  it('answers a bad or absurd start date with 400, before writing anything', async () => {
    const s = setup();
    for (const startDate of ['tomorrow', '1800-01-01', '2999-01-01']) {
      await expect(s.accounts.create({ firstName: 'A', lastName: 'B', email: 'a@b.test', title: 'T', startDate, salary: 1 }, s.as('HR_ADMIN')))
        .rejects.toBeInstanceOf(BadRequestException);
    }
    expect(s.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('trims names and titles and refuses blank ones', async () => {
    const dto = plainToInstance(CreateEmployeeDto, { firstName: '  ', lastName: ' Rao ', email: 'a@b.test', title: '', startDate: '2026-01-01', salary: 1 });
    const errors = await validate(dto);
    expect(errors.map((e) => e.property).sort()).toEqual(['firstName', 'title']);
    expect(dto.lastName).toBe('Rao');
  });
});
