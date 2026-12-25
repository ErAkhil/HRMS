import type { GeolocationService } from '../common/services/geolocation.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { EventsGateway } from '../events/events.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import { AttendanceClockService } from './attendance-clock.service';
import type { AttendanceContextService } from './attendance-context.service';
import type { CompOffService } from './comp-off.service';
import { DEFAULT_SCHEDULE } from './attendance-status.logic';

const user = { sub: 'u1', orgId: 'o1', employeeId: 'me', role: 'EMPLOYEE' } as JwtPayload;
const ctx = { orgId: 'o1', timezone: 'UTC', workDays: [0, 1, 2, 3, 4, 5, 6], minHours: 4, requireLocation: false, advanced: false };

describe('check-out racing an end-break', () => {
  it('locks the record and uses the break the end-break just saved, instead of counting it twice', async () => {
    const now = Date.now();
    const breakStart = new Date(now - 30 * 60_000);
    // What check-out read before the end-break committed.
    const stale = { id: 'r1', status: 'PRESENT', checkIn: new Date(now - 4 * 3_600_000), checkOut: null, breakMinutes: 0, idleMinutes: 0, breakStartedAt: breakStart };
    // What the end-break saved meanwhile.
    const fresh = { breakMinutes: 30, breakStartedAt: null, idleMinutes: 0, status: 'PRESENT' };
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const createMany = jest.fn();
    const queryRaw = jest.fn().mockResolvedValue([]);
    const tx = { $queryRaw: queryRaw, attendanceRecord: { findUniqueOrThrow: jest.fn().mockResolvedValue(fresh), updateMany }, breakPeriod: { createMany } };
    const prisma = {
      $transaction: (run: (t: unknown) => Promise<unknown>) => run(tx),
      attendanceRecord: { findUniqueOrThrow: jest.fn().mockResolvedValue({ ...stale, checkOut: new Date(), employee: { firstName: 'A', lastName: 'B', avatarUrl: null, title: 'T' } }) },
      employee: { findFirst: jest.fn().mockResolvedValue(null) },
      user: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const context = {
      forOrg: () => Promise.resolve(ctx),
      currentDay: () => Promise.resolve({ day: new Date(now).toISOString().slice(0, 10), schedule: DEFAULT_SCHEDULE, record: stale }),
      approvedLeaveOn: () => Promise.resolve({ fullDayOff: false, halfOff: null, remote: false }),
      isWorkingDay: () => Promise.resolve(true),
    };
    const clock = new AttendanceClockService(
      prisma as unknown as PrismaService, { emitToUser: jest.fn() } as unknown as EventsGateway, {} as GeolocationService,
      context as unknown as AttendanceContextService, { syncDay: jest.fn() } as unknown as CompOffService,
    );
    await clock.checkOut(user, {});
    expect(String((queryRaw.mock.calls[0] as unknown[])[0])).toContain('FOR UPDATE');
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'r1', checkOut: null }, data: expect.objectContaining({ breakMinutes: 30, breakStartedAt: null }) as unknown }));
    expect(createMany).not.toHaveBeenCalled();
  });
});

describe('check-in racing a leave approval', () => {
  function setup(fullDayOff: boolean) {
    const order: string[] = [];
    const executeRaw = jest.fn(() => { order.push('lock'); return Promise.resolve(0); });
    const create = jest.fn().mockResolvedValue({ status: 'PRESENT', checkIn: new Date(), employee: { firstName: 'A', lastName: 'B', avatarUrl: null, title: 'T' } });
    const tx = { $executeRaw: executeRaw, attendanceRecord: { create } };
    const approvedLeaveOn = jest.fn((_e: string, _d: string, db: unknown) => {
      order.push(db === tx ? 'leave-in-tx' : 'leave-outside');
      return Promise.resolve({ fullDayOff, halfOff: null, remote: false });
    });
    const context = {
      forOrg: () => Promise.resolve(ctx),
      currentDay: () => Promise.resolve({ day: new Date().toISOString().slice(0, 10), schedule: DEFAULT_SCHEDULE, record: null }),
      approvedLeaveOn,
      isWorkingDay: () => Promise.resolve(true),
    };
    const prisma = {
      $transaction: (run: (t: unknown) => Promise<unknown>) => run(tx),
      employee: { findFirst: jest.fn().mockResolvedValue(null) },
      user: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const clock = new AttendanceClockService(
      prisma as unknown as PrismaService, { emitToUser: jest.fn() } as unknown as EventsGateway, {} as GeolocationService,
      context as unknown as AttendanceContextService, { syncDay: jest.fn() } as unknown as CompOffService,
    );
    return { clock, order, executeRaw, create };
  }

  it('takes the employee’s leave lock, then reads approved leave and saves the clock-in in the same transaction', async () => {
    const { clock, order, executeRaw, create } = setup(false);
    await clock.checkIn(user, {});
    expect(order).toEqual(['lock', 'leave-in-tx']);
    expect((executeRaw.mock.calls[0] as unknown[]).map(String).join('')).toContain('pg_advisory_xact_lock');
    expect(create).toHaveBeenCalled();
  });

  it('refuses when leave approved a moment ago covers the whole day, without saving anything', async () => {
    const { clock, create } = setup(true);
    await expect(clock.checkIn(user, {})).rejects.toThrow('You are on approved leave today');
    expect(create).not.toHaveBeenCalled();
  });
});
