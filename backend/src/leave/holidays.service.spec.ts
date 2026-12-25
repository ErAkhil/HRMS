import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { HolidaysService } from './holidays.service';
import { toDate } from './leave-dates';

const hr = { sub: 'u-hr', orgId: 'o1', employeeId: null, role: 'HR_ADMIN', email: 'hr@x.com' } as JwtPayload;
const policies = { ANNUAL: { unlimited: false, label: 'Annual Leave' }, COMP_OFF: { unlimited: false }, UNPAID: { unlimited: true } };

function setup(remaining: number, leave: { days: number } | null = null, kept = 0) {
  const deleteMany = jest.fn().mockResolvedValue({ count: 3 });
  const update = jest.fn().mockResolvedValue({});
  const holiday = { id: 'h1', orgId: 'o1', date: toDate('2027-01-01'), name: 'New Year', optional: false };
  const order: string[] = [];
  const executeRaw = jest.fn((parts: TemplateStringsArray, key: string) => { order.push(`lock:${key}`); return Promise.resolve(0); });
  const tx = {
    $executeRaw: executeRaw,
    holiday: {
      update: jest.fn((args: { data: { date?: Date } }) => Promise.resolve({ ...holiday, ...args.data })),
      create: jest.fn().mockResolvedValue(holiday),
      delete: jest.fn().mockResolvedValue(holiday),
      // After a removal there is no holiday left in the range.
      findMany: jest.fn().mockResolvedValue([]),
    },
    attendanceRecord: {
      deleteMany: jest.fn((args: unknown) => { order.push('delete'); return deleteMany(args) as Promise<{ count: number }>; }),
      // Absent people on the date, out of id order.
      findMany: jest.fn().mockResolvedValue([{ employeeId: 'e9' }, { employeeId: 'e2' }]),
      count: jest.fn().mockResolvedValue(kept),
    },
    leaveRequest: {
      findMany: jest.fn().mockResolvedValue(leave ? [{ id: 'l1', employeeId: 'e1', leaveType: 'ANNUAL', startDate: toDate('2027-01-01'), endDate: toDate('2027-01-01'), halfDay: false, days: leave.days }] : []),
      update,
    },
    organization: { findUniqueOrThrow: jest.fn().mockResolvedValue({ workDays: [1, 2, 3, 4, 5] }) },
    employee: { findUnique: jest.fn().mockResolvedValue({ firstName: 'Divya', lastName: 'S' }) },
  };
  const prisma = {
    holiday: { findFirst: jest.fn().mockResolvedValue(holiday) },
    organization: { findUnique: jest.fn().mockResolvedValue({ attendanceLastRun: toDate('2027-01-05') }) },
    $transaction: (run: (t: unknown) => Promise<unknown>) => run(tx),
  };
  const balances = { forEmployee: jest.fn().mockResolvedValue([{ leaveType: 'ANNUAL', label: 'Annual Leave', remaining }]) };
  const settings = { context: () => Promise.resolve({ policies }) };
  const audit = { log: jest.fn() };
  const service = new HolidaysService(prisma as never, audit as never, balances as never, settings as never);
  return { service, deleteMany, update, audit, order };
}

describe('holiday changes', () => {
  it('clear only absences carrying an automatic note on a new holiday', async () => {
    const { service, deleteMany } = setup(5);
    await expect(service.create({ date: '2027-01-01', name: 'New Year' }, hr, 'ip')).resolves.toMatchObject({ note: null });
    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        date: toDate('2027-01-01'), status: 'ABSENT', checkIn: null,
        notes: { in: expect.arrayContaining(['No clock-in recorded', 'Leave cancelled']) as unknown },
      }) as unknown,
    });
  });

  it('keep absences without a note, which HR may have set, and say so', async () => {
    const { service } = setup(5, null, 2);
    const saved = await service.create({ date: '2027-01-01', name: 'New Year' }, hr, 'ip');
    expect(saved.note).toContain('2 absence(s) on 2027-01-01 were recorded without a note');
  });

  it('take everyone’s leave lock in id order before touching attendance', async () => {
    const { service, order } = setup(5, { days: 1 });
    await service.create({ date: '2027-01-01', name: 'New Year' }, hr, 'ip');
    expect(order).toEqual(['lock:e1', 'lock:e2', 'lock:e9', 'delete']);
  });

  it('say the old date stays without absences when a holiday moves off a settled day', async () => {
    const { service } = setup(5);
    const saved = await service.update('h1', { date: '2027-01-02' }, hr, 'ip');
    expect(saved.note).toContain('Nobody will be marked absent on 2027-01-01');
  });

  it('refuse a removal that would push a leave balance below zero', async () => {
    // 2027-01-01 is a Friday: without the holiday the leave uses one more day.
    const { service, update, audit } = setup(-1, { days: 0 });
    await expect(service.remove('h1', hr, 'ip')).rejects.toThrow("Divya S's Annual Leave balance at -1 day(s)");
    expect(update).toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('allow a removal the balance can cover', async () => {
    const { service, deleteMany } = setup(0, { days: 0 });
    // The day was already settled, so the answer says nobody will be marked absent on it.
    await expect(service.remove('h1', hr, 'ip')).resolves.toEqual({ success: true, note: expect.stringContaining('Nobody will be marked absent on 2027-01-01') as unknown });
    expect(deleteMany).not.toHaveBeenCalled();
  });
});
