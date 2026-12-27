import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { HolidaysService } from './holidays.service';
import { toDate } from './leave-dates';

const hr = { sub: 'u-hr', orgId: 'o1', employeeId: null, role: 'HR_ADMIN', email: 'hr@x.com' } as JwtPayload;
const policies = { ANNUAL: { unlimited: false, label: 'Annual Leave' }, COMP_OFF: { unlimited: false }, UNPAID: { unlimited: true } };
const person = (id: string) => ({ id, firstName: id === 'e2' ? 'Ravi' : 'X', lastName: 'K', startDate: toDate('2026-01-01'), endDate: null, createdAt: new Date('2026-01-01T00:00:00Z'), workSchedule: null });

type Options = { leave?: { days: number } | null; kept?: number; lastRun?: string | null; holidayLeft?: boolean; manualAudit?: boolean };

function setup(remaining: number, { leave = null, kept = 0, lastRun = '2027-01-05', holidayLeft = false, manualAudit = false }: Options = {}) {
  const deleteMany = jest.fn().mockResolvedValue({ count: 3 });
  const createMany = jest.fn().mockResolvedValue({ count: 1 });
  const update = jest.fn().mockResolvedValue({});
  const holiday = { id: 'h1', orgId: 'o1', date: toDate('2027-01-01'), name: 'New Year', optional: false };
  const order: string[] = [];
  const executeRaw = jest.fn((parts: TemplateStringsArray, key: string) => { order.push(`lock:${key}`); return Promise.resolve(0); });
  const leaveRow = leave && { id: 'l1', employeeId: 'e1', leaveType: 'ANNUAL', status: 'APPROVED', startDate: toDate('2027-01-01'), endDate: toDate('2027-01-01'), halfDay: false, halfDayPeriod: null, days: leave.days };
  const tx = {
    $executeRaw: executeRaw,
    holiday: {
      update: jest.fn((args: { data: { date?: Date } }) => Promise.resolve({ ...holiday, ...args.data })),
      create: jest.fn().mockResolvedValue(holiday),
      delete: jest.fn().mockResolvedValue(holiday),
      // After a removal there is no holiday left in the range.
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(holidayLeft ? { optional: false } : null),
    },
    attendanceRecord: {
      deleteMany: jest.fn((args: unknown) => { order.push('delete'); return deleteMany(args) as Promise<{ count: number }>; }),
      // Absent people on the date, out of id order; e3 clocked in on it.
      findMany: jest.fn(({ where }: { where: { status?: string } }) =>
        Promise.resolve(where.status === 'ABSENT' ? [{ employeeId: 'e9' }, { employeeId: 'e2' }] : [{ employeeId: 'e3' }])),
      count: jest.fn().mockResolvedValue(kept),
      createMany,
    },
    leaveRequest: { findMany: jest.fn().mockResolvedValue(leaveRow ? [leaveRow] : []), update },
    organization: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ workDays: [1, 2, 3, 4, 5] }),
      findUnique: jest.fn().mockResolvedValue({ attendanceLastRun: lastRun ? toDate(lastRun) : null, createdAt: new Date('2026-01-01T00:00:00Z') }),
    },
    employee: {
      findUnique: jest.fn().mockResolvedValue({ firstName: 'Divya', lastName: 'S' }),
      findMany: jest.fn(({ select }: { select: { startDate?: boolean } }) =>
        Promise.resolve(select.startDate ? ['e1', 'e2', 'e3', 'e4'].map(person) : [person('e2')])),
    },
    workSchedule: { findFirst: jest.fn().mockResolvedValue(null) },
    auditLog: { findMany: jest.fn().mockResolvedValue(manualAudit ? [{ resource: 'Attendance Ravi K 2027-01-01' }] : []) },
  };
  const prisma = {
    holiday: { findFirst: jest.fn().mockResolvedValue(holiday) },
    $transaction: (run: (t: unknown) => Promise<unknown>) => run(tx),
  };
  const balances = { forEmployee: jest.fn().mockResolvedValue([{ leaveType: 'ANNUAL', label: 'Annual Leave', remaining }]) };
  const settings = { context: () => Promise.resolve({ policies, timezone: 'Asia/Kolkata', workDays: [1, 2, 3, 4, 5] }) };
  const audit = { log: jest.fn() };
  const service = new HolidaysService(prisma as never, audit as never, balances as never, settings as never);
  return { service, deleteMany, createMany, update, audit, order, tx };
}

describe('holiday changes', () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date('2027-01-10T06:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  it('clear automatic absences on a new holiday: automatic notes and note-less ones', async () => {
    const { service, deleteMany, createMany } = setup(5);
    await expect(service.create({ date: '2027-01-01', name: 'New Year' }, hr, 'ip')).resolves.toMatchObject({ note: expect.stringMatching(/^\d+ automatic absences? on 2027-01-01 removed\.$/) as unknown });
    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        date: toDate('2027-01-01'), status: 'ABSENT', checkIn: null, employeeId: { notIn: [] },
        OR: [{ notes: null }, { notes: { in: expect.arrayContaining(['No clock-in recorded', 'Leave cancelled']) as unknown } }],
      }) as unknown,
    });
    expect(createMany).not.toHaveBeenCalled();
  });

  it('keep an absence the audit trail shows HR set by hand', async () => {
    const { service, deleteMany } = setup(5, { manualAudit: true });
    await service.create({ date: '2027-01-01', name: 'New Year' }, hr, 'ip');
    expect(deleteMany).toHaveBeenCalledWith({ where: expect.objectContaining({ employeeId: { notIn: ['e2'] } }) as unknown });
  });

  it('say how many absences were kept', async () => {
    const { service } = setup(5, { kept: 2 });
    const saved = await service.create({ date: '2027-01-01', name: 'New Year' }, hr, 'ip');
    expect(saved.note).toContain('2 absence(s) on 2027-01-01 were set by hand or carry a note');
  });

  it('take everyone’s leave lock in id order before touching attendance', async () => {
    const { service, order } = setup(5, { leave: { days: 1 } });
    await service.create({ date: '2027-01-01', name: 'New Year' }, hr, 'ip');
    expect(order).toEqual(['lock:e1', 'lock:e2', 'lock:e9', 'delete']);
  });

  it('settle a removed past holiday as the day-end job would', async () => {
    const { service, createMany } = setup(0, { leave: { days: 0 } });
    const result = await service.remove('h1', hr, 'ip');
    expect(createMany).toHaveBeenCalledWith({
      data: [
        { employeeId: 'e1', date: toDate('2027-01-01'), status: 'ON_LEAVE', notes: null },
        { employeeId: 'e2', date: toDate('2027-01-01'), status: 'ABSENT', notes: 'No clock-in recorded' },
        { employeeId: 'e4', date: toDate('2027-01-01'), status: 'ABSENT', notes: 'No clock-in recorded' },
      ],
      skipDuplicates: true,
    });
    expect(result).toEqual({ success: true, note: '2 people marked absent and 1 marked on leave for 2027-01-01.' });
  });

  it('leave a day the job has not reached to the job', async () => {
    const { service, createMany } = setup(0, { lastRun: '2026-12-31' });
    await expect(service.remove('h1', hr, 'ip')).resolves.toEqual({ success: true, note: null });
    expect(createMany).not.toHaveBeenCalled();
  });

  it('settle the old date when a holiday moves off a settled day', async () => {
    const { service, createMany } = setup(5);
    const saved = await service.update('h1', { date: '2027-01-02' }, hr, 'ip');
    expect(createMany).toHaveBeenCalledTimes(1);
    expect(saved.note).toContain('3 people marked absent for 2027-01-01.');
  });

  it('settle nothing when only the name changes', async () => {
    const { service, createMany } = setup(5, { holidayLeft: true });
    const saved = await service.update('h1', { name: 'New Year Day' }, hr, 'ip');
    expect(createMany).not.toHaveBeenCalled();
    expect(saved.note ?? '').not.toContain('marked absent');
  });

  it('refuse a removal that would push a leave balance below zero', async () => {
    // 2027-01-01 is a Friday: without the holiday the leave uses one more day.
    const { service, update, audit } = setup(-1, { leave: { days: 0 } });
    await expect(service.remove('h1', hr, 'ip')).rejects.toThrow("Divya S's Annual Leave balance at -1 day(s)");
    expect(update).toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('list the current year on the company calendar by default', async () => {
    jest.setSystemTime(new Date('2026-12-31T19:00:00Z'));
    const { service } = setup(0);
    const findMany = jest.fn().mockResolvedValue([]);
    (service as unknown as { prisma: { holiday: { findMany: jest.Mock } } }).prisma.holiday.findMany = findMany;
    await service.list('o1', null);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { orgId: 'o1', date: { gte: toDate('2027-01-01'), lt: toDate('2028-01-01') } } }));
  });
});
