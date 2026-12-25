import type { GeolocationService } from '../common/services/geolocation.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { EventsGateway } from '../events/events.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import { AttendanceClockService } from './attendance-clock.service';
import type { AttendanceContextService } from './attendance-context.service';
import { AttendanceService } from './attendance.service';
import type { CompOffService } from './comp-off.service';
import { DEFAULT_SCHEDULE } from './attendance-status.logic';
import type { AuditService } from '../audit/audit.service';

const as = (role: JwtPayload['role']) => ({ sub: 'u1', orgId: 'o1', employeeId: 'me', role }) as JwtPayload;
const ctx = { orgId: 'o1', timezone: 'UTC', workDays: [0, 1, 2, 3, 4, 5, 6], minHours: 4, requireLocation: false, advanced: false };
const spot = { checkInLatitude: 1, checkInLongitude: 2, checkOutLatitude: 3, checkOutLongitude: 4 };

describe('AttendanceService.getTodayAttendance', () => {
  async function coordinates(role: JwtPayload['role'], managed: string[]) {
    const rows = ['me', 'report', 'stranger'].map((employeeId) => ({ id: employeeId, employeeId, date: new Date(), checkIn: null, checkOut: null, breakStartedAt: null, lateMinutes: 30, earlyMinutes: 5, overBreakMinutes: 7, ...spot }));
    const employee = { findMany: jest.fn().mockResolvedValue(managed.map((id) => ({ id }))) };
    const prisma = { employee, attendanceRecord: { findMany: jest.fn().mockResolvedValue(rows) } };
    const context = { forOrg: () => Promise.resolve(ctx) };
    const service = new AttendanceService(prisma as unknown as PrismaService, {} as EventsGateway, context as unknown as AttendanceContextService, {} as AuditService);
    const result = await service.getTodayAttendance(as(role));
    expect(result).toHaveLength(3);
    const shown = result.filter((r) => r.checkInLatitude === 1 && r.checkInLongitude === 2 && r.checkOutLatitude === 3 && r.checkOutLongitude === 4);
    const hidden = result.filter((r) => [r.checkInLatitude, r.checkInLongitude, r.checkOutLatitude, r.checkOutLongitude].every((v) => v === null));
    expect(shown.length + hidden.length).toBe(3);
    // Punctuality follows the same reach as location.
    expect(result.filter((r) => r.lateMinutes === 30 && r.earlyMinutes === 5 && r.overBreakMinutes === 7).map((r) => r.employeeId)).toEqual(shown.map((r) => r.employeeId));
    expect(hidden.every((r) => r.lateMinutes === null && r.earlyMinutes === null && r.overBreakMinutes === null)).toBe(true);
    return { shown: shown.map((r) => r.employeeId), employee };
  }

  it('gives employees only their own coordinates', async () => {
    const { shown, employee } = await coordinates('EMPLOYEE', []);
    expect(shown).toEqual(['me']);
    expect(employee.findMany).not.toHaveBeenCalled();
  });

  it('adds direct reports for managers', async () => {
    const { shown, employee } = await coordinates('MANAGER', ['report']);
    expect(shown).toEqual(['me', 'report']);
    expect(employee.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { AND: [{ orgId: 'o1', managerId: 'me' }, { id: { in: ['me', 'report', 'stranger'] } }] } }));
  });

  it('gives HR the whole company', async () => {
    const { shown } = await coordinates('HR_ADMIN', ['me', 'report', 'stranger']);
    expect(shown).toEqual(['me', 'report', 'stranger']);
  });
});

describe('clock-in and clock-out events', () => {
  it('tell the person, their manager and HR who and when, but not where', async () => {
    const emitToOrg = jest.fn();
    const emitToUser = jest.fn();
    const saved = {
      id: 'r1', status: 'PRESENT', checkIn: new Date(Date.now() - 3_600_000), checkOut: null as Date | null, breakMinutes: 0, idleMinutes: 0, breakStartedAt: null, hoursWorked: 1,
      checkInLocationName: 'Home Street 1', checkInLocationType: 'REMOTE', checkOutLocationName: 'Home Street 1', checkOutLocationType: 'REMOTE',
      employee: { firstName: 'A', lastName: 'B', avatarUrl: null, title: 'Dev' }, ...spot,
    };
    const save = jest.fn().mockResolvedValue(saved);
    const attendanceRecord = { create: save, update: save, upsert: save, updateMany: jest.fn().mockResolvedValue({ count: 1 }), findUnique: jest.fn().mockResolvedValue(saved), findUniqueOrThrow: save, findFirst: jest.fn().mockResolvedValue(null) };
    const day = new Date().toISOString().slice(0, 10);
    let record: typeof saved | null = null;
    const context = {
      forOrg: () => Promise.resolve(ctx),
      currentDay: () => Promise.resolve({ day, schedule: DEFAULT_SCHEDULE, record }),
      approvedLeaveOn: () => Promise.resolve({ fullDayOff: false, halfOff: null, remote: false }),
      isWorkingDay: () => Promise.resolve(true),
    };
    const clock = new AttendanceClockService(
      {
        attendanceRecord,
        employee: { findFirst: jest.fn().mockResolvedValue({ userId: 'u1', manager: { userId: 'boss', isActive: true, user: { role: 'MANAGER', isActive: true } } }) },
        user: { findMany: jest.fn().mockResolvedValue([{ id: 'hr' }]) },
        $transaction: (run: (tx: unknown) => Promise<unknown>) => run({ attendanceRecord, breakPeriod: { createMany: jest.fn() }, $queryRaw: jest.fn().mockResolvedValue([]), $executeRaw: jest.fn() }),
      } as unknown as PrismaService, { emitToOrg, emitToUser } as unknown as EventsGateway, {} as GeolocationService,
      context as unknown as AttendanceContextService, { syncDay: jest.fn() } as unknown as CompOffService,
    );
    await clock.checkIn(as('EMPLOYEE'), {});
    record = saved;
    await clock.checkOut(as('EMPLOYEE'), {});
    await new Promise((r) => setImmediate(r));
    expect(emitToOrg).not.toHaveBeenCalled();
    const events = emitToUser.mock.calls.map((c: unknown[]) => c[1]);
    expect(events).toEqual(expect.arrayContaining(['attendance:checkin', 'attendance:checkout']));
    expect([...new Set(emitToUser.mock.calls.map((c: unknown[]) => c[0]))].sort()).toEqual(['boss', 'hr', 'u1']);
    expect(JSON.stringify(emitToUser.mock.calls)).not.toMatch(/location|latitude|longitude|Home Street/i);
  });
});
