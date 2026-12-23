import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { toDate } from '../leave/leave-dates';
import type { PrismaService } from '../prisma/prisma.service';
import { MyDashboardService } from './my-dashboard.service';

type Args = { where: Record<string, unknown>; take?: number };

const me = (employeeId: string | null) =>
  ({ sub: 'u1', orgId: 'o1', employeeId, role: 'EMPLOYEE', email: 'a@x.com' }) as JwtPayload;

function setup(employee: unknown = null) {
  const list = (rows: unknown[] = []) => jest.fn<Promise<unknown[]>, [Args]>(() => Promise.resolve(rows));
  const count = (n = 0) => jest.fn<Promise<number>, [Args]>(() => Promise.resolve(n));
  const prisma = {
    organization: { findUniqueOrThrow: () => Promise.resolve({ timezone: 'Asia/Kolkata', workDays: [1, 2, 3, 4, 5] }) },
    holiday: { findMany: list([{ date: toDate('2026-12-25'), name: 'Christmas', optional: false }]) },
    employee: { findFirst: jest.fn<Promise<unknown>, [Args]>(() => Promise.resolve(employee)) },
    attendanceRecord: {
      findMany: list([
        { status: 'PRESENT', checkIn: new Date('2026-12-21T03:30:00Z'), hoursWorked: '8.25' },
        { status: 'LATE', checkIn: new Date('2026-12-22T03:54:00Z'), hoursWorked: '7.5' },
        { status: 'ABSENT', checkIn: null, hoursWorked: null },
      ]),
    },
    leaveRequest: { findMany: list(), count: count(7) },
    claim: { count: count(1) },
    attendanceCorrection: { count: count(2) },
    task: { count: count(3) },
    payslip: { findFirst: jest.fn<Promise<unknown>, [Args]>(() => Promise.resolve({ grossPay: '1000.50', netPay: '900', payrollRun: { month: 11, year: 2026 } })) },
  };
  return { prisma, service: new MyDashboardService(prisma as unknown as PrismaService) };
}

const EMPLOYEE = {
  id: 'e1', firstName: 'A', lastName: 'B', employeeCode: 'EMP-0001', title: 'Dev', email: 'a@x.com', phone: null, avatarUrl: null,
  employmentType: 'Full-time', startDate: toDate('2025-06-10'), department: { name: 'IT' },
  manager: { firstName: 'M', lastName: 'N', title: 'Lead' }, workSchedule: null, _count: { reports: 0 },
};

describe('MyDashboardService', () => {
  // 01:30 on 23 December in India, still the 22nd in UTC.
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-22T20:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  it("reads only the caller's own employee record, in their company", async () => {
    const { prisma, service } = setup(EMPLOYEE);
    await service.getMine(me('e1'));
    expect(prisma.employee.findFirst.mock.calls[0][0].where).toEqual({ id: 'e1', orgId: 'o1' });
    for (const model of [prisma.attendanceRecord.findMany, prisma.leaveRequest.findMany, prisma.leaveRequest.count, prisma.claim.count]) {
      for (const [args] of model.mock.calls) expect(args.where.employeeId).toBe('e1');
    }
    for (const [args] of prisma.task.count.mock.calls) expect(args.where).toMatchObject({ orgId: 'o1', assigneeId: 'e1' });
    expect(prisma.payslip.findFirst.mock.calls[0][0].where).toEqual({ employeeId: 'e1', payrollRun: { orgId: 'o1', status: 'PROCESSED' } });
  });

  it("sums the company month's attendance", async () => {
    const data = await setup(EMPLOYEE).service.getMine(me('e1'));
    expect(data.month).toMatchObject({ label: '2026-12', present: 1, late: 1, absent: 1, hoursWorked: 15.8, avgCheckIn: '09:12' });
    expect(data.profile).toMatchObject({ name: 'A B', startDate: '2025-06-10', tenureMonths: 18, manager: { name: 'M N', title: 'Lead' } });
    expect(data.latestPayslip).toEqual({ month: 11, year: 2026, gross: 1000.5, net: 900 });
    expect(data.upcomingLeave.total).toBe(7);
  });

  it('gives an account without an employee record no profile and zeros', async () => {
    const { prisma, service } = setup();
    const data = await service.getMine(me(null));
    expect(prisma.employee.findFirst).not.toHaveBeenCalled();
    expect(prisma.attendanceRecord.findMany).not.toHaveBeenCalled();
    expect(data).toMatchObject({ profile: null, latestPayslip: null, tasks: { open: 0, overdue: 0, dueThisWeek: 0 }, upcomingLeave: { items: [], total: 0 } });
    expect(data.holidaysAhead).toEqual([{ date: '2026-12-25', name: 'Christmas', optional: false }]);
  });

  it('treats an employee id from another company as no record', async () => {
    const data = await setup(null).service.getMine(me('other-company'));
    expect(data.profile).toBeNull();
  });
});
