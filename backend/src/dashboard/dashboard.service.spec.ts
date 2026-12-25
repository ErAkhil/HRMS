import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { toDate } from '../leave/leave-dates';
import type { PrismaService } from '../prisma/prisma.service';
import { DashboardService } from './dashboard.service';

const as = (role: JwtPayload['role']) => ({ sub: 'u1', orgId: 'o1', employeeId: 'boss', role, email: 'a@x.com' }) as JwtPayload;
const REPORTS = { AND: [{ orgId: 'o1', managerId: 'boss' }, { isActive: true }] };
const COMPANY = { AND: [{ orgId: 'o1' }, { isActive: true }] };

type Args = { where: Record<string, unknown>; include?: Record<string, { where?: unknown; select?: unknown }>; take?: number };

function setup() {
  const list = (rows: unknown[] = []) => jest.fn<Promise<unknown[]>, [Args]>(() => Promise.resolve(rows));
  const count = (n = 0) => jest.fn<Promise<number>, [Args]>(() => Promise.resolve(n));
  const employee = {
    id: 'e1', firstName: 'A', lastName: 'B', avatarUrl: null, department: null, leaveRequests: [],
    attendance: [{ status: 'PRESENT', checkIn: new Date('2026-12-23T03:30:00Z') }],
  };
  const prisma = {
    organization: { findUniqueOrThrow: () => Promise.resolve({ timezone: 'Asia/Kolkata' }) },
    employee: { findMany: list([employee]), count: count(60), findUnique: () => Promise.resolve({ firstName: 'A' }) },
    leaveRequest: { count: count(), findMany: list() },
    task: { groupBy: list(), count: count() },
    performanceReview: { count: count() },
    attendanceRecord: { groupBy: list() },
    department: { findMany: list([{ name: 'IT', _count: { employees: 1 } }]) },
    payrollRun: { findFirst: () => Promise.resolve(null) },
    jobPosting: { count: count(9), findMany: list([{ id: 'j', title: 'T', department: 'IT', type: 'F', _count: { candidates: 0 } }]) },
    onboardingRecord: { findMany: list() },
  };
  return { prisma, service: new DashboardService(prisma as unknown as PrismaService) };
}

describe('DashboardService', () => {
  // 01:30 on 23 December in India, still the 22nd in UTC.
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-22T20:00:00Z') }));
  afterEach(() => jest.useRealTimers());
  const today = toDate('2026-12-23');

  it("reads the company's own day", async () => {
    const { prisma, service } = setup();
    const data = await service.getManagerData(as('MANAGER'));
    expect(prisma.employee.findMany.mock.calls[0][0].include?.attendance.where).toEqual({ date: today });
    expect(prisma.employee.findMany.mock.calls[0][0].include?.leaveRequests.where).toMatchObject({ startDate: { lte: today }, endDate: { gte: today } });
    expect(prisma.task.count.mock.calls[0][0].where.dueDate).toEqual({ lt: today });
    expect(data.teamMembers[0].checkin).toMatch(/^9:00\sAM$/);
  });

  it.each([['MANAGER', REPORTS], ['HR_ADMIN', COMPANY]] as const)('shows %s only the people they manage', async (role, team) => {
    const { prisma, service } = setup();
    await service.getManagerData(as(role));
    expect(prisma.employee.findMany.mock.calls[0][0].where).toEqual(team);
    for (const [args] of prisma.employee.count.mock.calls) expect(args.where).toMatchObject(team);
    expect(prisma.performanceReview.count.mock.calls[0][0].where.reviewee).toEqual(team);
    for (const args of [prisma.task.groupBy.mock.calls[0][0], prisma.task.count.mock.calls[0][0]]) {
      expect(args.where.assignee).toEqual(role === 'MANAGER' ? REPORTS : undefined);
    }
  });

  it('counts late arrivals and other check-ins as present, and leaves leavers out of pending leave', async () => {
    const { prisma, service } = setup();
    await service.getManagerData(as('MANAGER'));
    const present = prisma.employee.count.mock.calls[1][0].where as { attendance: { some: { OR: { status?: { in: string[] } }[] } } };
    expect(present.attendance.some.OR).toEqual([{ checkIn: { not: null } }, { status: { in: ['PRESENT', 'LATE', 'HALF_DAY', 'REMOTE', 'ON_DUTY'] } }]);
    expect((prisma.leaveRequest.count.mock.calls[0][0].where as { AND: unknown[] }).AND).toContainEqual({ employee: { isActive: true } });
  });

  it('counts the whole team, not only the people listed', async () => {
    const { service } = setup();
    expect(await service.getManagerData(as('MANAGER'))).toMatchObject({ teamSize: 60, presentCount: 60, attendancePct: 100 });
  });


  it('leaves people who have left out of department headcounts', async () => {
    const { prisma, service } = setup();
    await service.getLeadershipData(as('HR_ADMIN'));
    expect(prisma.department.findMany.mock.calls[0][0].include?._count.select).toEqual({ employees: { where: { isActive: true } } });
  });
});
