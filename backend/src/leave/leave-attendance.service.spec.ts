import type { HalfDayPeriod, Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { LeaveApprovalsService } from './leave-approvals.service';
import { LeaveAttendanceService } from './leave-attendance.service';
import { LeaveService } from './leave.service';
import { toDate, toKey } from './leave-dates';

// 2026-12-16 is a Wednesday, already settled by the day-end job.
const DAY = toDate('2026-12-16');
type Row = { id: string; date: Date; status: string; checkIn: Date | null; checkOut: Date | null };
type Where = { status?: string | { not: string }; checkIn?: null; date?: { in?: Date[]; gte?: Date; lte?: Date; lt?: Date }; OR?: Where[] };

function setup(otherHalf: HalfDayPeriod | null, status: string | null, checkIn: Date | null = null, employment = { start: toDate('2020-01-01') }) {
  let rows: Row[] = status ? [{ id: 'r1', date: DAY, status, checkIn, checkOut: null }] : [];
  const matches = (r: Row, w: Where): boolean =>
    (!w.OR || w.OR.some((o) => matches(r, o))) &&
    (!w.status || (typeof w.status === 'string' ? r.status === w.status : r.status !== w.status.not)) && (w.checkIn === undefined || !r.checkIn)
    && (!w.date?.in || w.date.in.some((d) => +d === +r.date))
    && (!w.date?.gte || r.date >= w.date.gte) && (!w.date?.lte || r.date <= w.date.lte) && (!w.date?.lt || r.date < w.date.lt);
  const db = {
    organization: { findUnique: () => Promise.resolve({ workDays: [1, 2, 3, 4, 5], timezone: 'UTC', attendanceLastRun: DAY, createdAt: new Date('2020-01-01T00:00:00Z') }) },
    employee: { findUnique: () => Promise.resolve({ startDate: employment.start, endDate: null, createdAt: new Date('2020-01-01T00:00:00Z') }) },
    holiday: { findMany: () => Promise.resolve([]) },
    leaveRequest: { findMany: () => Promise.resolve(otherHalf ? [{ halfDayPeriod: otherHalf }] : []) },
    attendanceRecord: {
      findMany: ({ where }: { where: Where }) => Promise.resolve(rows.filter((r) => matches(r, where))),
      createMany: ({ data }: { data: { date: Date; status: string }[] }) => {
        for (const d of data) if (!rows.some((r) => +r.date === +d.date)) rows.push({ id: toKey(d.date), checkIn: null, checkOut: null, ...d });
        return Promise.resolve({});
      },
      updateMany: ({ where, data }: { where: Where; data: Partial<Row> }) => {
        rows.filter((r) => matches(r, where)).forEach((r) => Object.assign(r, data));
        return Promise.resolve({});
      },
      deleteMany: ({ where }: { where: Where }) => {
        rows = rows.filter((r) => !matches(r, where));
        return Promise.resolve({});
      },
    },
  } as unknown as Prisma.TransactionClient;
  const leave = { orgId: 'o1', employeeId: 'e1', leaveType: 'ANNUAL' as const, startDate: DAY, endDate: DAY, halfDay: true, halfDayPeriod: 'SECOND' as const };
  return { service: new LeaveAttendanceService(), db, leave, status: () => rows[0]?.status ?? null };
}

describe('half-day leave and attendance', () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-18T12:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  it.each([
    ['both halves approved turn an absence into leave', 'FIRST', 'ABSENT', 'ON_LEAVE'],
    ['both halves approved fill a held day', 'FIRST', null, 'ON_LEAVE'],
    ['one half leaves the absence', null, 'ABSENT', 'ABSENT'],
    ['the same half twice is still one half', 'SECOND', 'ABSENT', 'ABSENT'],
  ] as const)('approving: %s', async (_name, other, before, after) => {
    const { service, db, leave, status } = setup(other, before);
    await service.markOnLeave(db, leave);
    expect(status()).toBe(after);
  });

  it('approving never touches a day that was worked', async () => {
    const { service, db, leave, status } = setup('FIRST', 'PRESENT', DAY);
    await service.markOnLeave(db, leave);
    expect(status()).toBe('PRESENT');
  });

  it.each([
    ['one of two halves undoes the leave day', 'FIRST', 'ON_LEAVE', 'ABSENT'],
    ['the approved half releases a day held for the pending one', null, null, 'ABSENT'],
    ['a single half leaves leave set by hand', null, 'ON_LEAVE', 'ON_LEAVE'],
  ] as const)('cancelling: %s', async (_name, other, before, after) => {
    const { service, db, leave, status } = setup(other, before);
    await service.clearOnLeave(db, leave);
    expect(status()).toBe(after);
  });
});

describe('days that were never working days for the person', () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-18T12:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  it('rejecting leave from before the start date writes no absence', async () => {
    const { service, db, leave, status } = setup(null, null, null, { start: toDate('2026-12-17') });
    await service.releaseHeldDays(db, { ...leave, halfDay: false, halfDayPeriod: null });
    expect(status()).toBeNull();
  });

  it('rejecting leave within the employment still records the absence', async () => {
    const { service, db, leave, status } = setup(null, null);
    await service.releaseHeldDays(db, { ...leave, halfDay: false, halfDayPeriod: null });
    expect(status()).toBe('ABSENT');
  });

  it('cancelling old leave from before the start date removes the day instead of marking it absent', async () => {
    const { service, db, leave, status } = setup(null, 'ON_LEAVE', null, { start: toDate('2026-12-17') });
    await service.clearOnLeave(db, { ...leave, halfDay: false, halfDayPeriod: null });
    expect(status()).toBeNull();
  });
});

describe('deciding and cancelling', () => {
  const hr = { sub: 'u-hr', orgId: 'o1', employeeId: null, role: 'HR_ADMIN', email: 'hr@x.com' } as JwtPayload;

  /** Two people act on one request. The lock is real, reads and writes take a turn each, and writes exist only in a transaction. */
  function race(initial: 'PENDING' | 'APPROVED') {
    const { db, status } = setup(null, initial === 'APPROVED' ? 'ON_LEAVE' : null);
    const row = {
      id: 'l1', employeeId: 'e1', leaveType: 'ANNUAL', startDate: DAY, endDate: DAY, days: 1, halfDay: false, halfDayPeriod: null, status: initial as string,
      approvedAt: null, cancelledAt: null, createdAt: DAY, updatedAt: DAY, approvals: [], employee: { orgId: 'o1', managerId: null, isActive: true },
    };
    const turn = () => new Promise((done) => setImmediate(done));
    const read = async () => { await turn(); return { ...row }; };
    let lock: Promise<void> = Promise.resolve();
    const prisma = {
      leaveRequest: { findFirst: read },
      user: { findMany: () => Promise.resolve([{ id: 'u-hr', role: 'HR_ADMIN', email: 'hr@x.com', isActive: true, employee: null }]) },
      $transaction: async (run: (tx: unknown) => Promise<unknown>) => {
        let release: (() => void) | null = null;
        const slow = (name: 'createMany' | 'updateMany' | 'deleteMany') => async (args: never) => {
          await turn();
          if (!release) throw new Error('attendance written without the lock');
          return (db.attendanceRecord[name] as unknown as (a: never) => Promise<unknown>)(args);
        };
        const tx = {
          ...db,
          $executeRaw: async () => {
            const before = lock;
            lock = new Promise((done) => { release = done; });
            await before;
          },
          $queryRaw: async () => { await turn(); return row.status === 'PENDING' ? [{ id: 'l1' }] : []; },
          leaveRequest: {
            updateMany: async ({ where, data }: { where: { status: string }; data: Partial<typeof row> }) => {
              await turn();
              if (row.status !== where.status) return { count: 0 };
              Object.assign(row, data);
              return { count: 1 };
            },
            findUniqueOrThrow: read,
          },
          attendanceRecord: { findMany: (args: never) => (db.attendanceRecord.findMany as unknown as (a: never) => Promise<unknown>)(args), createMany: slow('createMany'), updateMany: slow('updateMany'), deleteMany: slow('deleteMany') },
        };
        try {
          return await run(tx);
        } finally {
          (release as (() => void) | null)?.();
        }
      },
    };
    const none = {} as never;
    const approvals = new LeaveApprovalsService(prisma as never, none, none, { active: () => Promise.resolve([]) } as never);
    const notify = { decided: () => Promise.resolve(), cancelled: () => Promise.resolve() };
    const rules = { firstWorkedDay: () => Promise.resolve(null) };
    const service = new LeaveService(prisma as never, none, none, rules as never, new LeaveAttendanceService(), notify as never, approvals);
    return { service, row, status, turn };
  }

  // The later the cancel starts, the further the approval has got.
  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('agree with attendance when a cancel starts %i steps into an approval', async (steps) => {
    const { service, row, status, turn } = race('PENDING');
    const cancel = async () => {
      for (let i = 0; i < steps; i++) await turn();
      return service.cancelLeave('l1', hr);
    };
    const results = await Promise.allSettled([service.approveLeave('l1', hr), cancel()]);
    expect(results.some((r) => r.status === 'fulfilled')).toBe(true);
    for (const r of results) if (r.status === 'rejected') expect(String(r.reason)).toMatch(/already|changed in the meantime/);
    expect(row.status === 'APPROVED').toBe(status() === 'ON_LEAVE');
  });

  it('cancelling approved leave clears the day under the same lock', async () => {
    const { service, row, status } = race('APPROVED');
    await service.cancelLeave('l1', hr);
    expect([row.status, status()]).toEqual(['CANCELLED', 'ABSENT']);
  });
});
