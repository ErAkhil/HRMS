import type { AttendanceStatus } from '@prisma/client';
import type { EventsGateway } from '../events/events.gateway';
import type { GeolocationService } from '../common/services/geolocation.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PlanService } from '../plan/plan.service';
import type { PrismaService } from '../prisma/prisma.service';
import { toDate, toKey } from '../leave/leave-dates';
import { AttendanceClockService } from './attendance-clock.service';
import { AttendanceContextService } from './attendance-context.service';
import { AttendanceDayService } from './attendance-day.service';
import type { AttendanceNotifier } from './attendance-notifier.service';
import { DEFAULT_SCHEDULE } from './attendance-status.logic';
import { zonedInstant } from './attendance-time';
import type { CompOffService } from './comp-off.service';

// 2026-12-16 is a Wednesday.
const D = '2026-12-16';
const NEXT = '2026-12-17';
const TZ = 'Asia/Kolkata';
const NIGHT = { ...DEFAULT_SCHEDULE, name: 'Night', startTime: '22:00', endTime: '06:00' };
const at = (day: string, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return zonedInstant(day, h * 60 + m, TZ);
};

type Row = {
  id: string; employeeId: string; date: Date; status: AttendanceStatus; checkIn: Date | null; checkOut: Date | null;
  breakMinutes: number; idleMinutes: number; breakStartedAt: Date | null; hoursWorked: number | null; notes: string | null;
  lateMinutes: number | null; earlyMinutes: number | null; autoClockedOut: boolean;
};
type Where = { id?: string; date?: Date; status?: AttendanceStatus; checkIn?: null | object; checkOut?: null; breakStartedAt?: Date | null };
type Change = Partial<Omit<Row, 'breakMinutes'>> & { breakMinutes?: number | { increment: number } };

function setup(schedule: typeof NIGHT, lastRun = '2026-12-15') {
  const rows: Row[] = [];
  const employee = { userId: 'u1', manager: null, firstName: 'A', lastName: 'B', avatarUrl: null, title: 'T', workSchedule: schedule };
  const settled = { day: toDate(lastRun) };
  let leaves: { leaveType: string; halfDay: boolean; halfDayPeriod: 'FIRST' | 'SECOND' | null; employeeId: string; status: string }[] = [];
  const add = (data: Partial<Row>) => {
    const row: Row = {
      id: `r${rows.length + 1}`, employeeId: 'e1', date: toDate(D), status: 'PRESENT', checkIn: null, checkOut: null, breakMinutes: 0, idleMinutes: 0,
      breakStartedAt: null, hoursWorked: null, notes: null, lateMinutes: null, earlyMinutes: null, autoClockedOut: false, ...data,
    };
    rows.push(row);
    return row;
  };
  const matches = (r: Row, w: Where) =>
    (w.id === undefined || r.id === w.id) &&
    (w.date === undefined || +r.date === +w.date) &&
    (w.status === undefined || r.status === w.status) &&
    (w.checkIn === undefined || (w.checkIn === null ? r.checkIn === null : r.checkIn !== null)) &&
    (w.checkOut === undefined || r.checkOut === null) &&
    (w.breakStartedAt === undefined || +(r.breakStartedAt ?? 0) === +(w.breakStartedAt ?? 0));

  const breaks: { recordId: string; start: Date; end: Date; minutes: number }[] = [];
  const prisma = {
    $transaction: (run: (tx: unknown) => Promise<unknown>) => run(prisma),
    $queryRaw: () => Promise.resolve([]),
    $executeRaw: () => Promise.resolve(0),
    user: { findMany: () => Promise.resolve([]) },
    breakPeriod: {
      createMany: ({ data }: { data: (typeof breaks)[number][] }) => {
        breaks.push(...data);
        return Promise.resolve({ count: data.length });
      },
      create: ({ data }: { data: (typeof breaks)[number] }) => {
        breaks.push(data);
        return Promise.resolve(data);
      },
      findMany: ({ where }: { where: { recordId: string } }) => Promise.resolve(breaks.filter((b) => b.recordId === where.recordId)),
    },
    idlePeriod: { findMany: () => Promise.resolve([]) },
    organization: {
      findUnique: () => Promise.resolve({
        timezone: TZ, workDays: [1, 2, 3, 4, 5], attendanceMinHours: 4, attendanceRequireLocation: false,
        compOffFullDayMinutes: 480, compOffHalfDayMinutes: 240, compOffValidDays: 0,
      }),
      findUniqueOrThrow: () => Promise.resolve({ attendanceLastRun: settled.day, createdAt: new Date('2020-01-01T00:00:00Z') }),
      update: ({ data }: { data: { attendanceLastRun: Date } }) => {
        settled.day = data.attendanceLastRun;
        return Promise.resolve({});
      },
    },
    employee: {
      findFirst: () => Promise.resolve(employee),
      // The employee joined on D, so earlier days have nothing to settle.
      findMany: () => Promise.resolve([{ id: 'e1', startDate: toDate(D), endDate: null, createdAt: new Date('2020-01-01T00:00:00Z'), workSchedule: schedule }]),
    },
    workSchedule: { findFirst: () => Promise.resolve(null), findMany: () => Promise.resolve([schedule]) },
    holiday: { findUnique: () => Promise.resolve(null) },
    leaveRequest: { findMany: () => Promise.resolve(leaves) },
    attendanceRecord: {
      // A copy, as Prisma returns, so later writes don't show in a row already read.
      findUnique: ({ where }: { where: { employeeId_date: { date: Date } } }) => {
        const row = rows.find((r) => +r.date === +where.employeeId_date.date);
        return Promise.resolve(row ? { ...row } : null);
      },
      findUniqueOrThrow: ({ where }: { where: { id: string } }) => Promise.resolve({ ...rows.find((r) => r.id === where.id), employee }),
      findMany: ({ where }: { where: { date: Date | { lt: Date } } }) => {
        const { date } = where;
        return Promise.resolve(date instanceof Date
          ? rows.filter((r) => +r.date === +date)
          : rows.filter((r) => r.date < date.lt && r.checkIn && !r.checkOut).map((r) => ({ ...r, employee })));
      },
      create: ({ data }: { data: Partial<Row> }) => Promise.resolve({ ...add(data), employee }),
      createMany: ({ data }: { data: Partial<Row>[] }) => {
        data.forEach(add);
        return Promise.resolve({ count: data.length });
      },
      updateMany: ({ where, data }: { where: Where; data: Change }) => {
        const hit = rows.filter((r) => matches(r, where));
        for (const r of hit) {
          const { breakMinutes, ...rest } = data;
          Object.assign(r, rest);
          if (typeof breakMinutes === 'number') r.breakMinutes = breakMinutes;
          else if (breakMinutes) r.breakMinutes += breakMinutes.increment;
        }
        return Promise.resolve({ count: hit.length });
      },
    },
  } as unknown as PrismaService;

  const context = new AttendanceContextService(prisma, { hasPlan: () => Promise.resolve(true) } as unknown as PlanService);
  const compOffs = { syncDay: () => Promise.resolve() } as unknown as CompOffService;
  const emitToOrg = jest.fn();
  const emitToUser = jest.fn();
  const autoClockedOut = jest.fn();
  const clock = new AttendanceClockService(prisma, { emitToOrg, emitToUser } as unknown as EventsGateway, {} as GeolocationService, context, compOffs);
  const days = new AttendanceDayService(prisma, context, compOffs, { autoClockedOut } as unknown as AttendanceNotifier);
  const user = { sub: 'u1', orgId: 'o1', employeeId: 'e1', role: 'EMPLOYEE' } as JwtPayload;
  const on = <T>(day: string, hhmm: string, work: () => Promise<T>) => {
    jest.setSystemTime(at(day, hhmm));
    return work();
  };
  return {
    rows, add, emitToOrg, emitToUser, autoClockedOut, breaks,
    approveLeave: () => { leaves = [{ leaveType: 'ANNUAL', halfDay: false, halfDayPeriod: null, employeeId: 'e1', status: 'APPROVED' }]; },
    approveHalves: (...halves: ('FIRST' | 'SECOND')[]) => {
      leaves = halves.map((halfDayPeriod) => ({ leaveType: 'ANNUAL', halfDay: true, halfDayPeriod, employeeId: 'e1', status: 'APPROVED' }));
    },
    checkIn: (day: string, t: string) => on(day, t, () => clock.checkIn(user, {})),
    checkOut: (day: string, t: string) => on(day, t, () => clock.checkOut(user, {})),
    startBreak: (day: string, t: string) => on(day, t, () => clock.startBreak(user)),
    endBreak: (day: string, t: string) => on(day, t, () => clock.endBreak(user)),
    today: (day: string, t: string) => on(day, t, () => clock.myToday(user)),
    dayEnd: (day: string, t: string) => days.runOrg('o1', at(day, t)),
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('checking in over an existing record', () => {
  it('replaces a mistaken absence with normal status and lateness', async () => {
    const s = setup(DEFAULT_SCHEDULE);
    s.add({ status: 'ABSENT', notes: 'Marked by mistake' });
    await s.checkIn(D, '09:30');
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]).toMatchObject({ status: 'LATE', lateMinutes: 30, checkIn: at(D, '09:30'), notes: null });
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(s.emitToOrg).not.toHaveBeenCalled();
    expect(s.emitToUser).toHaveBeenCalledWith('u1', 'attendance:status-changed', { employeeId: 'e1', previousStatus: 'ABSENT', status: 'LATE' });
    await s.checkOut(D, '18:00');
    expect(s.rows[0]).toMatchObject({ status: 'LATE', hoursWorked: 8.5, earlyMinutes: null });
  });

  it.each([
    ['PRESENT', 'LATE', 120],
    ['LATE', 'LATE', 120],
    ['REMOTE', 'REMOTE', 120],
    ['HALF_DAY', 'HALF_DAY', null],
    ['ON_DUTY', 'ON_DUTY', null],
  ] as const)('%s set by hand becomes %s', async (before, after, lateMinutes) => {
    const s = setup(DEFAULT_SCHEDULE);
    s.add({ status: before, notes: 'kept' });
    await s.checkIn(D, '11:00');
    expect(s.rows[0]).toMatchObject({ status: after, lateMinutes, notes: 'kept' });
    await s.checkOut(D, '16:00');
    expect(s.rows[0]).toMatchObject({ status: after, earlyMinutes: lateMinutes === null ? null : 120 });
  });

  it('still refuses leave and a second check-in', async () => {
    const onLeave = setup(DEFAULT_SCHEDULE);
    onLeave.add({ status: 'ON_LEAVE' });
    await expect(onLeave.checkIn(D, '09:00')).rejects.toThrow('approved leave');

    const absent = setup(DEFAULT_SCHEDULE);
    absent.add({ status: 'ABSENT' });
    absent.approveLeave();
    await expect(absent.checkIn(D, '09:00')).rejects.toThrow('approved leave');

    const twice = setup(DEFAULT_SCHEDULE);
    await twice.checkIn(D, '09:00');
    await expect(twice.checkIn(D, '09:01')).rejects.toThrow('Already checked in');
  });
});

describe('overnight shift', () => {
  it('takes breaks and clocks out the next morning on the start day', async () => {
    const s = setup(NIGHT);
    await s.checkIn(D, '22:30');
    await s.startBreak(D, '23:50');
    await s.endBreak(NEXT, '00:20');
    await s.startBreak(NEXT, '02:00');
    await s.endBreak(NEXT, '02:30');
    expect(await s.today(NEXT, '03:00')).toMatchObject({
      day: D,
      record: {
        breakMinutes: 60,
        breaks: [{ start: at(D, '23:50'), end: at(NEXT, '00:20') }, { start: at(NEXT, '02:00'), end: at(NEXT, '02:30') }],
        away: [],
      },
      schedule: { start: '22:00', end: '06:00', startsAt: at(D, '22:00'), endsAt: at(NEXT, '06:00') },
    });
    await s.checkOut(NEXT, '05:00');
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]).toMatchObject({ date: toDate(D), status: 'LATE', lateMinutes: 30, earlyMinutes: 60, breakMinutes: 60, hoursWorked: 5.5 });
    await expect(s.checkIn(NEXT, '05:10')).rejects.toThrow('Already checked in');
  });

  it('saves a break still running at clock-out as ending then', async () => {
    const s = setup(NIGHT);
    await s.checkIn(D, '22:00');
    await s.startBreak(NEXT, '04:40');
    await s.checkOut(NEXT, '05:00');
    expect(s.breaks).toEqual([{ recordId: s.rows[0].id, start: at(NEXT, '04:40'), end: at(NEXT, '05:00'), minutes: 20 }]);
    expect(s.rows[0]).toMatchObject({ breakMinutes: 20, breakStartedAt: null });
  });

  it('records a check-in after midnight on the day the shift started', async () => {
    const s = setup(NIGHT);
    await s.dayEnd(NEXT, '00:15');
    expect(s.rows).toHaveLength(0);
    await s.checkIn(NEXT, '00:30');
    expect(s.rows[0]).toMatchObject({ date: toDate(D), status: 'LATE', lateMinutes: 150 });
  });

  it('leaves a running session open, then closes a forgotten one at the shift end', async () => {
    const s = setup(NIGHT);
    await s.checkIn(D, '22:00');
    expect(await s.dayEnd(NEXT, '00:15')).toMatchObject({ autoClosed: 0, days: 1, absent: 0 });
    expect(await s.dayEnd(NEXT, '09:45')).toMatchObject({ autoClosed: 0 });
    expect(await s.dayEnd(NEXT, '10:00')).toMatchObject({ autoClosed: 1, absent: 0 });
    expect(s.rows[0]).toMatchObject({ checkOut: at(NEXT, '06:00'), hoursWorked: 8, autoClockedOut: true, status: 'PRESENT' });
    expect(s.autoClockedOut).toHaveBeenCalledWith('e1', D, '06:00 on 2026-12-17 (the end of your shift)');
    await s.checkIn(NEXT, '22:00');
    expect(s.rows.map((r) => toKey(r.date))).toEqual([D, NEXT]);
  });

  it('ends a forgotten break where the job closes the shift', async () => {
    const s = setup(NIGHT);
    await s.checkIn(D, '22:00');
    await s.startBreak(NEXT, '05:30');
    expect(await s.dayEnd(NEXT, '10:00')).toMatchObject({ autoClosed: 1 });
    expect(s.breaks).toEqual([{ recordId: s.rows[0].id, start: at(NEXT, '05:30'), end: at(NEXT, '06:00'), minutes: 30 }]);
    expect(s.rows[0]).toMatchObject({ breakMinutes: 30, hoursWorked: 7.5 });
  });

  it('refuses a clock-out once the session has expired, even before the job runs', async () => {
    const s = setup(NIGHT);
    await s.checkIn(D, '22:00');
    await expect(s.checkOut(NEXT, '10:00')).rejects.toThrow('Cannot check out');
  });

  it('marks a no-show absent once, after the shift ends, and not for the next day', async () => {
    const s = setup(NIGHT);
    expect(await s.dayEnd(NEXT, '00:15')).toMatchObject({ days: 1, absent: 0 });
    expect(await s.dayEnd(NEXT, '05:45')).toMatchObject({ days: 0, absent: 0 });
    expect(await s.dayEnd(NEXT, '06:00')).toMatchObject({ days: 0, absent: 1 });
    expect(await s.dayEnd(NEXT, '23:45')).toMatchObject({ absent: 0 });
    expect(s.rows.map((r) => [toKey(r.date), r.status])).toEqual([[D, 'ABSENT']]);
  });

  it('still settles the night when the job was down until a later day', async () => {
    const s = setup(NIGHT);
    await s.dayEnd(NEXT, '00:15');
    expect(await s.dayEnd('2026-12-18', '12:00')).toMatchObject({ days: 1, absent: 2 });
    expect(s.rows.map((r) => toKey(r.date))).toEqual([D, NEXT]);
  });

  it('ends daytime work by a night worker at midnight', async () => {
    const s = setup(NIGHT);
    await s.checkIn(D, '09:00');
    expect(await s.dayEnd(NEXT, '00:15')).toMatchObject({ autoClosed: 1 });
    expect(s.rows[0].checkOut).toEqual(at(D, '23:59'));
  });
});

describe('day shift', () => {
  it('cannot be left open and clocked out the next day', async () => {
    const s = setup(DEFAULT_SCHEDULE);
    await s.checkIn(D, '09:00');
    await expect(s.checkOut(NEXT, '00:01')).rejects.toThrow('Cannot check out');
    await expect(s.startBreak(NEXT, '00:01')).rejects.toThrow('clocked in');
    expect(await s.dayEnd(NEXT, '00:15')).toMatchObject({ autoClosed: 1, days: 1, absent: 0 });
    expect(s.rows[0]).toMatchObject({ checkOut: at(D, '23:59'), hoursWorked: 14.98, autoClockedOut: true });
    expect(s.autoClockedOut).toHaveBeenCalledWith('e1', D, '11:59 PM on 2026-12-16');
  });

  it('is a half day when closed automatically with the other half on leave', async () => {
    const s = setup(DEFAULT_SCHEDULE);
    s.approveHalves('SECOND');
    await s.checkIn(D, '09:00');
    await s.dayEnd(NEXT, '00:15');
    expect(s.rows[0]).toMatchObject({ autoClockedOut: true, status: 'HALF_DAY' });
  });

  it('is leave, not an absence, when both halves are approved leave', async () => {
    const both = setup(DEFAULT_SCHEDULE);
    both.approveHalves('FIRST', 'SECOND');
    expect(await both.dayEnd(NEXT, '00:15')).toMatchObject({ absent: 0, onLeave: 1 });
    const one = setup(DEFAULT_SCHEDULE);
    one.approveHalves('FIRST');
    expect(await one.dayEnd(NEXT, '00:15')).toMatchObject({ absent: 1, onLeave: 0 });
  });

  it('is marked absent on the first run after midnight', async () => {
    const s = setup(DEFAULT_SCHEDULE);
    expect(await s.dayEnd(NEXT, '00:00')).toMatchObject({ days: 1, absent: 1 });
    expect(await s.dayEnd(NEXT, '00:15')).toMatchObject({ days: 0, absent: 0 });
  });
});
