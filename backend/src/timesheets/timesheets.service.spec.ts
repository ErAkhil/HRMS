import { BadRequestException, ConflictException } from '@nestjs/common';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { TimesheetWeekService } from './timesheet-week.service';
import { TimesheetsService } from './timesheets.service';

jest.mock('../leave/leave-dates', () => ({
  ...jest.requireActual<object>('../leave/leave-dates'),
  todayIn: () => '2026-12-23',
}));

const me = { sub: 'u1', orgId: 'o1', employeeId: 'me', role: 'EMPLOYEE' } as JwtPayload;
const week = '2026-12-21';
const row = (extra: object = {}) => ({ billable: true, minutes: [60, 0, 0, 0, 0, 0, 0], ...extra });

function setup({ locked = false, projects = [{ id: 'p1', status: 'ACTIVE' }], tasks = [{ id: 't1', projectId: 'p1' }], kept = [] as { projectId: string }[], start = '2024-01-01' } = {}) {
  const db = {
    organization: { findUnique: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) },
    timesheet: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({ id: 'ts1' }),
      updateMany: jest.fn().mockResolvedValue({ count: locked ? 0 : 1 }),
    },
    timesheetEntry: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      aggregate: jest.fn().mockResolvedValue({ _sum: { minutes: 0 } }),
      findMany: jest.fn().mockResolvedValue(kept),
      findFirst: jest.fn().mockResolvedValue({
        id: 'e1', timesheetId: 'ts1', date: new Date('2026-12-21T00:00:00Z'), projectId: null, taskId: null, minutes: 60, billable: true, note: null,
        timesheet: { weekStart: new Date('2026-12-21T00:00:00Z') },
      }),
    },
    project: { findMany: jest.fn().mockResolvedValue(projects) },
    task: { findMany: jest.fn().mockResolvedValue(tasks) },
    attendanceRecord: { findMany: jest.fn().mockResolvedValue([]) },
    employee: {
      findUnique: jest.fn().mockResolvedValue({ firstName: 'Ann', lastName: 'Lee' }),
      findFirst: jest.fn().mockResolvedValue({ startDate: new Date(`${start}T00:00:00Z`), endDate: null }),
    },
    $transaction: jest.fn(),
  };
  db.$transaction.mockImplementation((fn: (tx: typeof db) => unknown) => fn(db));
  const prisma = db as unknown as PrismaService;
  return { service: new TimesheetsService(prisma, new TimesheetWeekService(prisma)), db };
}

describe('TimesheetsService employment and project rules', () => {
  it('refuses hours before the person started', async () => {
    const { service, db } = setup({ start: '2026-12-22' });
    await expect(service.saveWeek(me, { week, rows: [row()] })).rejects.toThrow('You started on 2026-12-22');
    expect(db.employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'me', orgId: 'o1' } }));
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('refuses new hours on a completed project, but keeps ones already in the week', async () => {
    const closed = setup({ projects: [{ id: 'p1', status: 'COMPLETED' }] });
    await expect(closed.service.addEntry(me, { date: week, projectId: 'p1', minutes: 60 })).rejects.toThrow('completed or cancelled');
    expect(closed.db.timesheetEntry.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { projectId: { in: ['p1'] }, timesheet: { employeeId: 'me', weekStart: new Date('2026-12-21T00:00:00Z') } },
    }));
    const kept = setup({ projects: [{ id: 'p1', status: 'COMPLETED' }], kept: [{ projectId: 'p1' }] });
    await kept.service.saveWeek(me, { week, rows: [row({ projectId: 'p1' })] });
    expect(kept.db.timesheetEntry.createMany).toHaveBeenCalled();
  });
});

describe('TimesheetsService', () => {
  it('reads a week without creating anything', async () => {
    const { service, db } = setup();
    await expect(service.myWeek(me, '2026-12-24')).resolves.toMatchObject({ id: null, status: 'DRAFT', weekStart: week, editable: true, totalMinutes: 0 });
    expect(db.timesheet.upsert).not.toHaveBeenCalled();
  });

  it('needs an employee profile', async () => {
    const { service } = setup();
    await expect(service.myWeek({ ...me, employeeId: null })).rejects.toThrow(BadRequestException);
  });

  it('saves the week and reopens a rejected one as a draft', async () => {
    const { service, db } = setup();
    await service.saveWeek(me, { week, rows: [row({ taskId: 't1' })] });
    expect(db.timesheet.updateMany).toHaveBeenCalledWith({ where: { id: 'ts1', status: { in: ['DRAFT', 'REJECTED'] } }, data: { status: 'DRAFT' } });
    expect(db.timesheetEntry.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ timesheetId: 'ts1', taskId: 't1', projectId: 'p1', minutes: 60 })],
    });
  });

  describe('a submitted or approved week', () => {
    it('refuses a save', async () => {
      const { service, db } = setup({ locked: true });
      await expect(service.saveWeek(me, { week, rows: [row()] })).rejects.toThrow(ConflictException);
      expect(db.timesheetEntry.deleteMany).not.toHaveBeenCalled();
    });

    it('refuses a new entry', async () => {
      const { service, db } = setup({ locked: true });
      await expect(service.addEntry(me, { date: '2026-12-22', minutes: 30 })).rejects.toThrow(ConflictException);
      expect(db.timesheetEntry.create).not.toHaveBeenCalled();
    });

    it('refuses an edit or delete', async () => {
      const { service, db } = setup({ locked: true });
      await expect(service.updateEntry(me, 'e1', { minutes: 90 })).rejects.toThrow(ConflictException);
      await expect(service.deleteEntry(me, 'e1')).rejects.toThrow(ConflictException);
      expect(db.timesheetEntry.update).not.toHaveBeenCalled();
      expect(db.timesheetEntry.delete).not.toHaveBeenCalled();
    });
  });

  it("finds entries only on the person's own timesheet in their org", async () => {
    const { service, db } = setup();
    db.timesheetEntry.findFirst.mockResolvedValue(null);
    await expect(service.deleteEntry(me, 'someone-elses')).rejects.toThrow('Entry not found');
    expect(db.timesheetEntry.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'someone-elses', timesheet: { employeeId: 'me', orgId: 'o1' } } }));
  });

  it("refuses another org's project", async () => {
    const { service, db } = setup({ projects: [] });
    await expect(service.saveWeek(me, { week, rows: [row({ projectId: 'other-org' })] })).rejects.toThrow('Project not found');
    expect(db.project.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['other-org'] }, orgId: 'o1' } }));
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('refuses a task assigned to someone else', async () => {
    const { service, db } = setup({ tasks: [] });
    await expect(service.addEntry(me, { date: '2026-12-22', minutes: 30, taskId: 't9' })).rejects.toThrow('assigned to you');
    expect(db.task.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['t9'] }, orgId: 'o1', OR: [{ assigneeId: 'me' }, { timesheetEntries: { some: { timesheet: { employeeId: 'me' } } } }] } }));
  });

  it("refuses a task from a different project", async () => {
    const { service } = setup({ projects: [{ id: 'p2', status: 'ACTIVE' }] });
    await expect(service.saveWeek(me, { week, rows: [row({ projectId: 'p2', taskId: 't1' })] })).rejects.toThrow('different project');
  });

  it.each([
    ['a future day', { date: '2026-12-24', minutes: 30 }, "can't log"],
    ['more than a day', { date: '2026-12-22', minutes: 1441 }, 'between 1 minute'],
  ])('refuses %s', async (_why, dto, message) => {
    const { service } = setup();
    await expect(service.addEntry(me, dto)).rejects.toThrow(message);
  });

  it('refuses an entry that takes the day past 24 hours', async () => {
    const { service, db } = setup();
    db.timesheetEntry.aggregate.mockResolvedValue({ _sum: { minutes: 1400 } });
    await expect(service.addEntry(me, { date: '2026-12-22', minutes: 60 })).rejects.toThrow('more than 24 hours');
    expect(db.timesheetEntry.create).not.toHaveBeenCalled();
  });

  describe('submit', () => {
    it('moves only an own draft or rejected week with entries', async () => {
      const { service, db } = setup();
      await service.submit(me, '2026-12-23');
      expect(db.timesheet.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { employeeId: 'me', weekStart: new Date('2026-12-21T00:00:00Z'), status: { in: ['DRAFT', 'REJECTED'] }, entries: { some: {} } },
        data: expect.objectContaining({ status: 'SUBMITTED' }) as object,
      }));
    });

    it('says when the week is already submitted', async () => {
      const { service, db } = setup({ locked: true });
      db.timesheet.findUnique.mockResolvedValue({ status: 'APPROVED', _count: { entries: 3 } });
      await expect(service.submit(me, week)).rejects.toThrow('already approved');
    });

    it('says when there is nothing to submit', async () => {
      const { service } = setup({ locked: true });
      await expect(service.submit(me, week)).rejects.toThrow('Log some hours');
    });
  });
});
