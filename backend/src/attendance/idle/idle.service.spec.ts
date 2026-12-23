import type { JwtPayload } from '../../auth/types/jwt-payload.type';
import type { PrismaService } from '../../prisma/prisma.service';
import type { AttendanceContextService } from '../attendance-context.service';
import type { CompOffService } from '../comp-off.service';
import type { IdleAlertsService } from './idle-alerts.service';
import { IdleService } from './idle.service';

const user = { sub: 'u1', orgId: 'o1', employeeId: 'e1', role: 'EMPLOYEE' } as JwtPayload;
const at = (hhmm: string) => new Date(`2026-12-19T${hhmm}:00Z`);

function setup(checkOut: Date | null, halfOff: 'FIRST' | null = null) {
  const record = {
    id: 'r1', employeeId: 'e1', date: at('00:00'), checkIn: at('09:00'), checkOut, breakMinutes: 0, idleMinutes: 0, status: 'PRESENT',
  };
  const update = jest.fn(({ data }: { data: { idleMinutes?: { increment: number } } }) =>
    Promise.resolve({ ...record, idleMinutes: data.idleMinutes?.increment ?? 0 }));
  const tx = {
    $executeRaw: () => Promise.resolve(0),
    idlePeriod: { findMany: () => Promise.resolve([]), create: () => Promise.resolve({ id: 'i1' }) },
    attendanceRecord: { update },
  };
  const prisma = {
    organization: { findUniqueOrThrow: () => Promise.resolve({ idleMinutes: 5, idleAlertMinutes: 0 }) },
    user: { findUnique: () => Promise.resolve({ idleNoticeAckAt: at('00:00') }) },
    employee: { findFirst: () => Promise.resolve({ idleExempt: false }) },
    attendanceRecord: { findFirst: () => Promise.resolve(record) },
    $transaction: (run: (t: typeof tx) => Promise<unknown>) => run(tx),
  } as unknown as PrismaService;
  const ctx = { orgId: 'o1', timezone: 'UTC', minHours: 4, advanced: true };
  const context = {
    forOrg: () => Promise.resolve(ctx),
    approvedLeaveOn: () => Promise.resolve({ fullDayOff: false, halfOff, remote: false }),
  } as unknown as AttendanceContextService;
  const syncDay = jest.fn().mockResolvedValue(undefined);
  const service = new IdleService(
    prisma, context, { evaluate: () => Promise.resolve() } as unknown as IdleAlertsService, { syncDay } as unknown as CompOffService,
  );
  const answer = () => service.answer(user, { start: at('10:00').toISOString(), end: at('11:00').toISOString(), category: 'AWAY', source: 'WEB' } as never);
  return { answer, update, syncDay, tx, ctx };
}

describe('IdleService.answer', () => {
  beforeEach(() => jest.useFakeTimers({ now: at('18:30') }));
  afterEach(() => jest.useRealTimers());

  it('works out the comp-off again when a deduction changes a closed day', async () => {
    const { answer, update, syncDay, tx, ctx } = setup(at('18:00'));
    await answer();
    expect(update).toHaveBeenLastCalledWith({ where: { id: 'r1' }, data: { hoursWorked: 8, status: 'PRESENT' } });
    expect(syncDay).toHaveBeenCalledWith(ctx, 'e1', '2026-12-19', tx);
  });

  it('keeps a half day a half day', async () => {
    const { answer, update } = setup(at('18:00'), 'FIRST');
    await answer();
    expect(update).toHaveBeenLastCalledWith({ where: { id: 'r1' }, data: { hoursWorked: 8, status: 'HALF_DAY' } });
  });

  it('leaves a running day to its clock-out', async () => {
    const { answer, syncDay } = setup(null);
    await answer();
    expect(syncDay).not.toHaveBeenCalled();
  });
});
