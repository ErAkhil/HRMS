import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { toDate } from '../leave/leave-dates';
import type { PrismaService } from '../prisma/prisma.service';
import { HrDashboardService } from './hr-dashboard.service';

type Args = { where: Record<string, unknown>; take?: number };

const hr = { sub: 'u1', orgId: 'o1', employeeId: 'boss', role: 'HR_ADMIN', email: 'a@x.com' } as JwtPayload;

function setup() {
  const list = (rows: unknown[] = []) => jest.fn<Promise<unknown[]>, [Args]>(() => Promise.resolve(rows));
  const count = (n = 0) => jest.fn<Promise<number>, [Args]>(() => Promise.resolve(n));
  const prisma = {
    organization: { findUniqueOrThrow: () => Promise.resolve({ timezone: 'Asia/Kolkata', workDays: [1, 2, 3, 4, 5] }) },
    employee: { count: count(4), findFirst: () => Promise.resolve({ firstName: 'A' }), findMany: list(), groupBy: list([{ employmentType: 'Full-time', _count: { _all: 4 } }]) },
    leaveRequest: { count: count(2), findMany: list() },
    performanceReview: { count: count(1) },
    attendanceRecord: { groupBy: list([{ status: 'PRESENT', _count: 3 }, { status: 'ON_DUTY', _count: 1 }]) },
    department: { findMany: list() },
    jobPosting: { count: count(9), findMany: list([{ id: 'j', title: 'T', department: 'IT', type: 'F', _count: { candidates: 0 } }]) },
    onboardingRecord: { findMany: list() },
    holiday: { findMany: list() },
    attendanceCorrection: { count: count(3) },
    claim: { count: count(5) },
    payrollRun: { findUnique: jest.fn<Promise<unknown>, [Args]>(() => Promise.resolve(null)) },
    candidate: { count: count(6), findMany: list() },
    $queryRaw: jest.fn(() => Promise.resolve([{ id: 'e9', firstName: 'C', lastName: 'D', startDate: toDate('2023-12-30') }])),
  };
  return { prisma, service: new HrDashboardService(prisma as unknown as PrismaService) };
}

describe('HrDashboardService', () => {
  // 01:30 on 23 December in India, still the 22nd in UTC.
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-22T20:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  it("reads the company's own day", async () => {
    const { prisma, service } = setup();
    const data = await service.getHrData(hr);
    expect(prisma.attendanceRecord.groupBy.mock.calls[0][0].where.date).toEqual(toDate('2026-12-23'));
    expect(prisma.payrollRun.findUnique.mock.calls[0][0].where).toEqual({ orgId_month_year: { orgId: 'o1', month: 12, year: 2026 } });
    expect(data.today).toMatchObject({ isWorkingDay: true, present: 3, onDuty: 1, notClockedIn: 4 });
  });

  it('keeps every query inside the company', async () => {
    const { prisma, service } = setup();
    await service.getHrData(hr);
    for (const model of [prisma.employee.count, prisma.employee.groupBy, prisma.employee.findMany, prisma.attendanceCorrection.count]) {
      for (const [args] of model.mock.calls) expect(args.where.orgId).toBe('o1');
    }
    for (const [args] of prisma.candidate.count.mock.calls) expect(args.where.job).toMatchObject({ orgId: 'o1' });
    expect(prisma.claim.count.mock.calls[0][0].where.employee).toEqual({ orgId: 'o1', isActive: true });
  });

  it('leaves people who have left out of today’s attendance and every pending count', async () => {
    const { prisma, service } = setup();
    await service.getHrData(hr);
    expect(prisma.attendanceRecord.groupBy.mock.calls[0][0].where.employee).toEqual({ orgId: 'o1', isActive: true });
    for (const [args] of prisma.leaveRequest.count.mock.calls) expect(args.where.employee).toEqual({ orgId: 'o1', isActive: true });
    expect(prisma.performanceReview.count.mock.calls[0][0].where.reviewee).toEqual({ orgId: 'o1', isActive: true });
    expect(prisma.attendanceCorrection.count.mock.calls[0][0].where.employee).toEqual({ isActive: true });
  });

  it('keeps the old fields and adds the new ones', async () => {
    const data = await setup().service.getHrData(hr);
    expect(data.openJobsCount).toBe(9);
    expect(data.jobPostings).toHaveLength(1);
    expect(data.approvals).toEqual({ leave: 2, corrections: 3, claims: 5, reviews: 1, total: 11 });
    expect(data.payroll).toEqual({ month: 12, year: 2026, status: 'NOT_STARTED', totalGross: 0, totalNet: 0, payslips: 0 });
    expect(data.people).toMatchObject({ active: 4, byType: [{ type: 'Full-time', count: 4 }], exitsScheduledTotal: 4 });
    expect(data.hiring).toEqual({ openJobs: 9, candidatesActive: 6, hiredThisMonth: 6, avgDaysToHire: null });
    expect(data.anniversaries).toEqual([{ id: 'e9', name: 'C D', date: '2026-12-30', years: 3 }]);
  });

  it('reports nobody missing on a day off', async () => {
    jest.setSystemTime(new Date('2026-12-26T06:00:00Z'));
    const data = await setup().service.getHrData(hr);
    expect(data.today).toMatchObject({ isWorkingDay: false, notClockedIn: 0 });
  });
});
