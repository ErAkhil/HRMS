import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PlanService } from '../plan/plan.service';
import type { PrismaService } from '../prisma/prisma.service';
import { ReportsService } from './reports.service';

describe('ReportsService.getCalendarData', () => {
  it.each([[true, 1], [false, 0]])('returns tasks only from PRO (has it: %s)', async (allowed, count) => {
    const task = { findMany: jest.fn().mockResolvedValue([{ id: 't1', title: 'Task', dueDate: new Date(), assignee: null }]) };
    const leave = { id: 'l1', leaveType: 'ANNUAL', employeeId: 'me', startDate: new Date(), endDate: new Date(), employee: { firstName: 'A', lastName: 'B', managerId: null } };
    const hasPlan = jest.fn().mockResolvedValue(allowed);
    const prisma = { task, leaveRequest: { findMany: jest.fn().mockResolvedValue([leave]) } };
    const service = new ReportsService(prisma as unknown as PrismaService, { hasPlan } as unknown as PlanService);
    const result = await service.getCalendarData(11, 2026, { sub: 'u1', orgId: 'o1', employeeId: 'me', role: 'EMPLOYEE' } as JwtPayload);
    expect(hasPlan).toHaveBeenCalledWith('o1', 'PRO');
    expect(result.leaveEvents).toHaveLength(1);
    expect(result.taskEvents).toHaveLength(count);
    expect(task.findMany).toHaveBeenCalledTimes(count);
  });

  it('shows an employee only the tasks they could list, not the company’s', async () => {
    const task = { findMany: jest.fn().mockResolvedValue([]) };
    const prisma = { task, leaveRequest: { findMany: jest.fn().mockResolvedValue([]) } };
    const service = new ReportsService(prisma as unknown as PrismaService, { hasPlan: jest.fn().mockResolvedValue(true) } as unknown as PlanService);
    await service.getCalendarData(11, 2026, { sub: 'u1', orgId: 'o1', employeeId: 'me', role: 'EMPLOYEE' } as JwtPayload);
    expect((task.findMany.mock.calls[0] as [{ where: { AND: unknown[] } }])[0].where.AND[0]).toEqual({ orgId: 'o1', OR: [{ assigneeId: 'me' }, { createdById: 'me' }] });
  });

  it('shows no tasks to an account without an employee record unless it is HR', async () => {
    const task = { findMany: jest.fn() };
    const hasPlan = jest.fn().mockResolvedValue(true);
    const prisma = { task, leaveRequest: { findMany: jest.fn().mockResolvedValue([]) } };
    const service = new ReportsService(prisma as unknown as PrismaService, { hasPlan } as unknown as PlanService);
    const result = await service.getCalendarData(11, 2026, { sub: 'u1', orgId: 'o1', employeeId: null, role: 'MANAGER' } as unknown as JwtPayload);
    expect(result.taskEvents).toEqual([]);
    expect(task.findMany).not.toHaveBeenCalled();
  });
});

describe('ReportsService.getReportsData', () => {
  it('counts only active people in each department', async () => {
    const departments = jest.fn().mockResolvedValue([{ name: 'Eng', _count: { employees: 3 } }]);
    const count = { count: jest.fn().mockResolvedValue(0) };
    const groups = { groupBy: jest.fn().mockResolvedValue([]) };
    const prisma = { employee: count, jobPosting: count, department: { findMany: departments }, leaveRequest: groups, task: groups };
    const service = new ReportsService(prisma as unknown as PrismaService, {} as PlanService);
    const result = await service.getReportsData({ sub: 'u1', orgId: 'o1', employeeId: 'me', role: 'HR_ADMIN' } as JwtPayload);
    expect(result.deptData).toEqual([{ name: 'Eng', count: 3 }]);
    expect(departments).toHaveBeenCalledWith(expect.objectContaining({ include: { _count: { select: { employees: { where: { orgId: 'o1', isActive: true } } } } } }));
  });

  it('limits a manager to their direct reports and their task board, and says so', async () => {
    const departments = jest.fn().mockResolvedValue([{ name: 'Eng', _count: { employees: 2 } }, { name: 'Sales', _count: { employees: 0 } }]);
    const employee = { count: jest.fn().mockResolvedValue(2) };
    const leaveRequest = { groupBy: jest.fn().mockResolvedValue([{ status: 'PENDING', _count: { status: 1 } }]) };
    const task = { groupBy: jest.fn().mockResolvedValue([]) };
    const prisma = { employee, jobPosting: { count: jest.fn().mockResolvedValue(4) }, department: { findMany: departments }, leaveRequest, task };
    const service = new ReportsService(prisma as unknown as PrismaService, {} as PlanService);
    const result = await service.getReportsData({ sub: 'u1', orgId: 'o1', employeeId: 'me', role: 'MANAGER' } as JwtPayload);
    const team = { orgId: 'o1', managerId: 'me', isActive: true };
    expect(employee.count).toHaveBeenCalledWith({ where: team });
    expect((leaveRequest.groupBy.mock.calls[0] as [{ where: unknown }])[0].where).toEqual({ employee: team });
    expect((task.groupBy.mock.calls[0] as [{ where: unknown }])[0].where).toEqual({ orgId: 'o1', OR: [{ assigneeId: 'me' }, { createdById: 'me' }, { assignee: { managerId: 'me' } }] });
    expect(result).toMatchObject({ scope: 'team', totalEmployees: 2, deptData: [{ name: 'Eng', count: 2 }], leaveMap: { PENDING: 1 } });
  });

  it('refuses an employee', async () => {
    const service = new ReportsService({} as PrismaService, {} as PlanService);
    await expect(service.getReportsData({ sub: 'u1', orgId: 'o1', employeeId: 'me', role: 'EMPLOYEE' } as JwtPayload)).rejects.toThrow('Reports are for managers and HR');
  });
});
