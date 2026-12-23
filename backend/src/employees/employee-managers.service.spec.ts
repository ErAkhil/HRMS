import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { setup, type Setup } from './employees.mock-spec';

describe('EmployeeManagersService.assign', () => {
  const bulk = (employeeIds: string[], managerId: string | null, mutate?: (s: Setup) => void) => {
    const s = setup();
    mutate?.(s);
    return { ...s, run: () => s.managers.assign({ employeeIds, managerId }, { ...s.as('HR_ADMIN'), employeeId: 'me' }, '1.2.3.4') };
  };

  it('moves everyone in one write inside one transaction', async () => {
    const s = bulk(['e1', 'e2'], 'm1');
    await expect(s.run()).resolves.toEqual({ updated: 2 });
    expect(s.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(s.prisma.employee.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['e1', 'e2'] }, orgId: 'o1' }, data: { managerId: 'm1' } });
    expect(s.audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ details: 'Reports to m1 L: e1 L, e2 L' }));
  });

  it.each([
    ['someone from another company is in the list', ['e1', 'x1'], 'm1', NotFoundException],
    ['the manager is from another company', ['e1', 'e2'], 'x1', BadRequestException],
    ['the manager is one of the people', ['e1', 'm1'], 'm1', BadRequestException],
    ['the manager is inactive', ['e1', 'e2'], 'gone', BadRequestException],
    ['one of them is above the manager', ['e1', 'top'], 'm1', BadRequestException],
  ])('changes nobody when %s', async (_, ids, managerId, error) => {
    const s = bulk(ids, managerId);
    await expect(s.run()).rejects.toBeInstanceOf(error);
    expect(s.prisma.employee.updateMany).not.toHaveBeenCalled();
    expect(s.audit.log).not.toHaveBeenCalled();
  });

  it('does not move the owner account for someone else', async () => {
    const s = bulk(['e1', 'e2'], 'm1', (x) => { x.table.e2.user = { role: 'SUPER_ADMIN', email: 'admin@monja.com' }; });
    await expect(s.run()).rejects.toBeInstanceOf(ForbiddenException);
    expect(s.prisma.employee.updateMany).not.toHaveBeenCalled();
  });

  it('clears everyone with null', async () => {
    const s = bulk(['m1'], null);
    await s.run();
    expect(s.prisma.employee.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { managerId: null } }));
  });
});
