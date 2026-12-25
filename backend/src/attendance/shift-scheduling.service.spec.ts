import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { toDate, toKey } from '../leave/leave-dates';
import { ShiftSchedulingService } from './shift-scheduling.service';
import type { ShiftType } from './shift-types';
import { dayOf, weekOf } from './shift-week.logic';

const hr = { sub: 'u1', orgId: 'o1', employeeId: null, role: 'HR_ADMIN' } as JwtPayload;
const boss = { sub: 'u2', orgId: 'o1', employeeId: 'boss', role: 'MANAGER' } as JwtPayload;
const staff = [{ id: 'e1', managerId: 'boss' }, { id: 'boss', managerId: 'hr1' }, { id: 'hr1', managerId: null }];
type Team = { orgId: string; managerId?: string; isActive: boolean };
const inTeam = (team: Team, id: string) => staff.some((e) => e.id === id && (team.managerId === undefined || e.managerId === team.managerId));
type Row = { id: string; employeeId: string; date: Date; shiftType: ShiftType; notes: string | null };

function setup(timezone = 'Asia/Kolkata') {
  const rows: Row[] = [];
  const prisma = {
    organization: { findUniqueOrThrow: () => Promise.resolve({ timezone }) },
    employee: {
      findMany: () => Promise.resolve([{ id: 'e1', firstName: 'A', lastName: 'B', title: 'T', avatarUrl: null, department: null }]),
      findFirst: ({ where }: { where: { AND: [Team, { id: string }] } }) => Promise.resolve(inTeam(where.AND[0], where.AND[1].id) ? { id: where.AND[1].id } : null),
      count: ({ where }: { where: { AND: [Team, { id: { in: string[] } }] } }) => Promise.resolve(where.AND[1].id.in.filter((id) => inTeam(where.AND[0], id)).length),
    },
    shiftAssignment: {
      findMany: ({ where }: { where: { date: { gte: Date; lte: Date } } }) =>
        Promise.resolve(rows.filter((r) => r.date >= where.date.gte && r.date <= where.date.lte)),
      upsert: ({ create }: { create: Omit<Row, 'id'> }) => {
        const row = { ...create, id: `${rows.length}` };
        rows.push(row);
        return Promise.resolve(row);
      },
      deleteMany: ({ where }: { where: { date: Date } }) => {
        const i = rows.findIndex((r) => +r.date === +where.date);
        if (i >= 0) rows.splice(i, 1);
        return Promise.resolve({ count: i >= 0 ? 1 : 0 });
      },
    },
    $transaction: (work: Promise<unknown>[]) => Promise.all(work),
  } as unknown as PrismaService;
  return { rows, service: new ShiftSchedulingService(prisma) };
}

afterEach(() => jest.useRealTimers());

describe('week rules', () => {
  it('starts every week on Monday', () => {
    for (const day of ['2026-12-21', '2026-12-23', '2026-12-27']) {
      expect(weekOf(day)[0]).toBe('2026-12-21');
      expect(weekOf(day)[6]).toBe('2026-12-27');
    }
  });

  it('reads the day from a full date and refuses an impossible one', () => {
    expect(dayOf('2026-12-21T00:00:00.000Z')).toBe('2026-12-21');
    expect(dayOf('2026-02-30')).toBeNull();
  });
});

// The old rules only failed on a server away from UTC: to see that, run this with TZ=Asia/Kolkata.
describe('roster dates', () => {
  it('names each column by its own date and saves a shift under the column it was put in', async () => {
    const { service, rows } = setup();
    const week = await service.getOrgWeekSchedule(hr, '2026-12-23');
    expect(week.days[0]).toEqual({ date: '2026-12-21', dayName: 'Mon', label: 'Dec 21' });
    expect(week.days[6]).toEqual({ date: '2026-12-27', dayName: 'Sun', label: 'Dec 27' });

    await service.upsertShiftAssignment(hr, { employeeId: 'e1', date: week.days[0].date, shiftType: 'MORNING' });
    expect(rows[0].date).toEqual(toDate('2026-12-21'));
    expect((await service.getOrgWeekSchedule(hr, '2026-12-23')).employees[0].assignments).toEqual({ '2026-12-21': 'MORNING' });
    expect(await service.clearShiftAssignment(hr, { employeeId: 'e1', date: week.days[0].date })).toMatchObject({ deleted: true });
  });

  it('copies each shift to the same weekday, from the start date the page sends', async () => {
    const { service, rows } = setup();
    await service.bulkAssignShifts(hr, { employeeIds: ['e1'], dates: ['2026-12-14', '2026-12-20'], shiftType: 'EVENING' });
    const { weekStart } = await service.getOrgWeekSchedule(hr, '2026-12-21');
    expect(await service.copyPreviousWeekSchedule(hr, { startDate: weekStart })).toMatchObject({ copied: 2 });
    expect(rows.slice(2).map((r) => toKey(r.date))).toEqual(['2026-12-21', '2026-12-27']);
  });
});

describe('ShiftSchedulingService', () => {
  it("opens the company's current week", async () => {
    // Sunday evening in UTC is already Monday in India.
    jest.useFakeTimers({ now: new Date('2026-12-20T20:00:00Z') });
    expect((await setup('Asia/Kolkata').service.getOrgWeekSchedule(hr)).days[0].date).toBe('2026-12-21');
    expect((await setup('UTC').service.getOrgWeekSchedule(hr)).days[0].date).toBe('2026-12-14');
  });

  it('keeps the rest rule across neighbouring days', async () => {
    const { service } = setup();
    await service.upsertShiftAssignment(hr, { employeeId: 'e1', date: '2026-12-21', shiftType: 'NIGHT' });
    await expect(service.upsertShiftAssignment(hr, { employeeId: 'e1', date: '2026-12-22', shiftType: 'MORNING' })).rejects.toThrow('after a NIGHT');
    expect(await service.bulkAssignShifts(hr, { employeeIds: ['e1'], dates: ['2026-12-22', '2026-12-23'], shiftType: 'MORNING' }))
      .toMatchObject({ updated: 1, skippedConflicts: 1 });
  });

  it('lets a manager roster only their direct reports, never HR, other teams or themselves', async () => {
    const { service, rows } = setup();
    await service.upsertShiftAssignment(boss, { employeeId: 'e1', date: '2026-12-21', shiftType: 'MORNING' });
    for (const employeeId of ['hr1', 'boss']) {
      await expect(service.upsertShiftAssignment(boss, { employeeId, date: '2026-12-21', shiftType: 'NIGHT' })).rejects.toThrow('not in your team');
      await expect(service.clearShiftAssignment(boss, { employeeId, date: '2026-12-21' })).rejects.toThrow('not in your team');
    }
    await expect(service.bulkAssignShifts(boss, { employeeIds: ['e1', 'hr1'], dates: ['2026-12-22'], shiftType: 'MORNING' })).rejects.toThrow('not in your team');
    expect(rows).toHaveLength(1);
  });

  it('refuses employees', async () => {
    const employee = { sub: 'u3', orgId: 'o1', employeeId: 'e1', role: 'EMPLOYEE' } as JwtPayload;
    await expect(setup().service.clearShiftAssignment(employee, { employeeId: 'e1', date: '2026-12-21' })).rejects.toThrow('You do not manage shifts');
  });

  it('refuses a date that does not exist', async () => {
    await expect(setup().service.getOrgWeekSchedule(hr, '2026-02-30')).rejects.toThrow('Invalid start date');
  });
});
