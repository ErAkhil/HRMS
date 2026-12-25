import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { Plan } from '@prisma/client';
import type { PlanService } from '../plan/plan.service';
import type { PrismaService } from '../prisma/prisma.service';
import { SearchService } from './search.service';
import { hiddenFromDirectory } from '../employees/directory-visibility';

jest.mock('../employees/directory-visibility', () => ({ hiddenFromDirectory: jest.fn().mockResolvedValue([]) }));
const hidden = hiddenFromDirectory as jest.MockedFunction<typeof hiddenFromDirectory>;

const onPlan = (plan: Plan) => ({ planOf: jest.fn().mockResolvedValue(plan) }) as unknown as PlanService;

async function leaveScope(role: JwtPayload['role']) {
  const none = { findMany: jest.fn().mockResolvedValue([]) };
  const leaveRequest = { findMany: jest.fn().mockResolvedValue([]) };
  const prisma = {
    employee: none, task: none, project: none, meeting: none, course: none, jobPosting: none, candidate: none, goal: none, leaveRequest,
  } as unknown as PrismaService;
  await new SearchService(prisma, onPlan('PRO_MAX')).globalSearch('doctor', { sub: 'u1', orgId: 'o1', employeeId: 'me', role } as JwtPayload);
  return (leaveRequest.findMany.mock.calls[0] as [{ where: { OR: unknown[] } }])[0].where.OR;
}

describe('SearchService leave results', () => {
  it('covers only the user’s own leave for employees', async () => {
    await expect(leaveScope('EMPLOYEE')).resolves.toEqual([{ employeeId: 'me' }]);
  });

  it('adds direct reports, not the whole org, for managers', async () => {
    await expect(leaveScope('MANAGER')).resolves.toEqual([{ employeeId: 'me' }, { employee: { orgId: 'o1', managerId: 'me' } }]);
  });

  it('covers the org for HR', async () => {
    await expect(leaveScope('HR_ADMIN')).resolves.toEqual([{ employeeId: 'me' }, { employee: { orgId: 'o1' } }]);
  });
});

describe('SearchService goal and link results', () => {
  async function search(role: JwtPayload['role'], employeeId: string | null = 'me') {
    const none = { findMany: jest.fn().mockResolvedValue([]) };
    const goal = { findMany: jest.fn().mockResolvedValue([]) };
    const project = { findMany: jest.fn().mockResolvedValue([]) };
    const employee = { findMany: jest.fn().mockResolvedValue([{ id: 'e2', firstName: 'Ann', lastName: 'Lee', title: 'Dev', avatarUrl: null, department: null }]) };
    const prisma = {
      employee, task: none, project, meeting: none, course: none, jobPosting: none, candidate: none, goal, leaveRequest: none,
    } as unknown as PrismaService;
    const result = await new SearchService(prisma, onPlan('PRO_MAX')).globalSearch('ann', { sub: 'u1', orgId: 'o1', employeeId, role } as JwtPayload);
    return { result, project, goals: (goal.findMany.mock.calls[0] as [{ where: { OR: unknown[] } }])[0].where.OR };
  }

  it('limits goals to the user’s own and the people they manage', async () => {
    expect((await search('EMPLOYEE')).goals).toEqual([{ employeeId: 'me' }]);
    expect((await search('MANAGER')).goals).toEqual([{ employeeId: 'me' }, { employee: { orgId: 'o1', managerId: 'me' } }]);
    expect((await search('MANAGER', null)).goals).toEqual([{ employeeId: '__NONE__' }]);
    expect((await search('HR_ADMIN')).goals).toEqual([{ employeeId: 'me' }, { employee: { orgId: 'o1' } }]);
  });

  it('offers employees no links to pages closed to them', async () => {
    const own = await search('EMPLOYEE');
    expect(own.result.employees[0].href).toBeNull();
    expect(own.project.findMany).not.toHaveBeenCalled();
    const manager = await search('MANAGER');
    expect(manager.result.employees[0].href).toBe('/employees/profile?id=e2');
    expect(manager.project.findMany).toHaveBeenCalled();
  });
});

describe('SearchService plan limits', () => {
  const KINDS = ['employee', 'leaveRequest', 'task', 'project', 'goal', 'course', 'jobPosting', 'candidate', 'meeting'];
  const user = { sub: 'u1', orgId: 'o1', employeeId: 'me', role: 'HR_ADMIN' } as JwtPayload;

  function setup() {
    const tables = Object.fromEntries(KINDS.map((k) => [k, { findMany: jest.fn().mockResolvedValue([]) }]));
    return { prisma: tables as unknown as PrismaService, searched: () => KINDS.filter((k) => tables[k].findMany.mock.calls.length) };
  }

  it.each([['BASIC', 2], ['PRO', 5], ['PRO_PLUS', 8], ['PRO_MAX', 9]] as const)('on %s looks up only what the plan includes', async (plan, kinds) => {
    const { prisma, searched } = setup();
    await new SearchService(prisma, onPlan(plan)).globalSearch('anna', user);
    expect(searched()).toEqual(KINDS.slice(0, kinds));
  });

  it('does not reuse results cached under another plan', async () => {
    const { prisma, searched } = setup();
    const plans = { planOf: jest.fn().mockResolvedValueOnce('BASIC').mockResolvedValue('PRO_MAX') } as unknown as PlanService;
    const search = new SearchService(prisma, plans);
    await search.globalSearch('anna', user);
    expect(searched()).toHaveLength(2);
    await search.globalSearch('anna', user);
    expect(searched()).toHaveLength(9);
  });
});

describe('SearchService meeting results', () => {
  function setup() {
    const none = { findMany: jest.fn().mockResolvedValue([]) };
    const meeting = { findMany: jest.fn().mockResolvedValue([]) };
    const prisma = {
      employee: none, task: none, project: none, meeting, course: none, jobPosting: none, candidate: none, goal: none, leaveRequest: none,
    } as unknown as PrismaService;
    return { search: new SearchService(prisma, onPlan('PRO_MAX')), meeting };
  }
  const whereOf = (meeting: { findMany: jest.Mock }, call = 0) => (meeting.findMany.mock.calls[call] as [{ where: unknown }])[0].where;
  const title = { title: { contains: 'sync', mode: 'insensitive' } };

  it('follows the meetings list: an employee finds meetings they join or scheduled', async () => {
    const { search, meeting } = setup();
    await search.globalSearch('Sync', { sub: 'u1', orgId: 'o1', employeeId: 'me', role: 'EMPLOYEE' } as JwtPayload);
    expect(whereOf(meeting)).toEqual({ AND: [{ orgId: 'o1', OR: [{ participants: { some: { employeeId: 'me' } } }, { createdById: 'u1' }] }, title] });
  });

  it('limits managers, like employees, to meetings they join or scheduled', async () => {
    const { search, meeting } = setup();
    await search.globalSearch('sync', { sub: 'u1', orgId: 'o1', employeeId: 'me', role: 'MANAGER' } as JwtPayload);
    expect(whereOf(meeting)).toEqual({ AND: [{ orgId: 'o1', OR: [{ participants: { some: { employeeId: 'me' } } }, { createdById: 'u1' }] }, title] });
  });

  it('keeps HR to their own company', async () => {
    const { search, meeting } = setup();
    await search.globalSearch('sync', { sub: 'u1', orgId: 'o1', employeeId: 'me', role: 'HR_ADMIN' } as JwtPayload);
    expect(whereOf(meeting)).toEqual({ AND: [{ orgId: 'o1' }, title] });
  });

  it('does not share cached results between two accounts without an employee profile', async () => {
    const { search, meeting } = setup();
    await search.globalSearch('sync', { sub: 'u1', orgId: 'o1', employeeId: null, role: 'EMPLOYEE' } as JwtPayload);
    await search.globalSearch('sync', { sub: 'u2', orgId: 'o1', employeeId: null, role: 'EMPLOYEE' } as JwtPayload);
    expect(meeting.findMany).toHaveBeenCalledTimes(2);
    expect(whereOf(meeting, 1)).toEqual({ AND: [{ orgId: 'o1', OR: [{ participants: { some: { employeeId: '__NONE__' } } }, { createdById: 'u2' }] }, title] });
  });
});

describe('SearchService task results', () => {
  async function taskWhere(role: JwtPayload['role'], employeeId: string | null = 'me') {
    const none = { findMany: jest.fn().mockResolvedValue([]) };
    const task = { findMany: jest.fn().mockResolvedValue([]) };
    const prisma = {
      employee: none, task, project: none, meeting: none, course: none, jobPosting: none, candidate: none, goal: none, leaveRequest: none,
    } as unknown as PrismaService;
    await new SearchService(prisma, onPlan('PRO_MAX')).globalSearch('zebra', { sub: 'u1', orgId: 'o1', employeeId, role } as JwtPayload);
    const call = task.findMany.mock.calls[0] as [{ where: { AND: unknown[] } }] | undefined;
    return call?.[0].where.AND[0];
  }

  it('uses the task board scope: a manager gets their own and their reports’ tasks, not HR’s', async () => {
    await expect(taskWhere('MANAGER')).resolves.toEqual({ orgId: 'o1', OR: [{ assigneeId: 'me' }, { createdById: 'me' }, { assignee: { managerId: 'me' } }] });
    await expect(taskWhere('EMPLOYEE')).resolves.toEqual({ orgId: 'o1', OR: [{ assigneeId: 'me' }, { createdById: 'me' }] });
    await expect(taskWhere('HR_ADMIN')).resolves.toEqual({ orgId: 'o1' });
    await expect(taskWhere('MANAGER', null)).resolves.toBeUndefined();
  });
});

describe('SearchService employee results', () => {
  async function employeeWhere(hiddenIds: string[]) {
    hidden.mockResolvedValueOnce(hiddenIds);
    const none = { findMany: jest.fn().mockResolvedValue([]) };
    const employee = { findMany: jest.fn().mockResolvedValue([]) };
    const prisma = {
      employee, task: none, project: none, meeting: none, course: none, jobPosting: none, candidate: none, goal: none, leaveRequest: none,
    } as unknown as PrismaService;
    const user = { sub: 'u9', orgId: 'o1', employeeId: 'me', role: 'EMPLOYEE' } as JwtPayload;
    await new SearchService(prisma, onPlan('PRO_MAX')).globalSearch('priya', user);
    expect(hidden).toHaveBeenLastCalledWith(prisma, user);
    return (employee.findMany.mock.calls[0] as [{ where: Record<string, unknown> }])[0].where;
  }

  it('leaves out people who chose not to show in the directory', async () => {
    expect((await employeeWhere(['e7'])).id).toEqual({ notIn: ['e7'] });
  });

  it('adds no filter when nobody is hidden from this viewer', async () => {
    expect(await employeeWhere([])).not.toHaveProperty('id');
  });
});
