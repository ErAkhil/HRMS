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
    expect(departments).toHaveBeenCalledWith(expect.objectContaining({ include: { _count: { select: { employees: { where: { isActive: true } } } } } }));
  });
});
