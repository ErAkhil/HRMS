import { ConflictException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { DelegationService } from '../leave/delegation.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { AttendanceContextService } from './attendance-context.service';
import { AttendanceCorrectionsService } from './attendance-corrections.service';
import type { AttendanceNotifier } from './attendance-notifier.service';
import { DEFAULT_SCHEDULE } from './attendance-status.logic';
import { CompOffService } from './comp-off.service';

const hr = { sub: 'u1', orgId: 'o1', employeeId: 'hr', role: 'HR_ADMIN' } as JwtPayload;
const date = new Date('2026-12-19T00:00:00Z');

function setup(claimed = 1, fullDayOff = false) {
  const log: string[] = [];
  const correction = {
    id: 'c1', employeeId: 'e1', date, status: 'PENDING', breakMinutes: 0, reason: 'Forgot', decisionNote: null, decidedAt: null, createdAt: date,
    checkIn: new Date('2026-12-19T09:00:00Z'), checkOut: new Date('2026-12-19T18:00:00Z'), employee: { id: 'e1' },
  };
  const step = (name: string, value: unknown = {}) => jest.fn(() => { log.push(name); return Promise.resolve(value); });
  const tx = {
    attendanceCorrection: { updateMany: step('status', { count: claimed }) },
    idlePeriod: { deleteMany: step('idle') },
    breakPeriod: { deleteMany: step('breaks') },
    attendanceRecord: { upsert: step('record'), findUnique: step('read record', { checkOut: correction.checkOut, hoursWorked: 9, autoClockedOut: false }) },
    compOff: { findUnique: step('read comp-off', null), upsert: step('comp-off') },
  };
  // Writes exist only on the transaction client, so any write outside it fails the test.
  const prisma = {
    attendanceCorrection: { findFirst: jest.fn().mockResolvedValue(correction) },
    attendanceRecord: { findUnique: jest.fn().mockResolvedValue(null) },
    employee: { findUnique: jest.fn().mockResolvedValue({ firstName: 'H', lastName: 'R' }) },
    $transaction: async (run: (t: typeof tx) => Promise<unknown>) => { await run(tx); log.push('commit'); },
  };
  const isWorkingDay = jest.fn().mockResolvedValue(false);
  const context = {
    forOrg: () => Promise.resolve({ orgId: 'o1', timezone: 'UTC', minHours: 4, advanced: true, compOff: { fullDayMinutes: 480, halfDayMinutes: 240, validDays: 0 } }),
    scheduleFor: () => Promise.resolve(DEFAULT_SCHEDULE),
    approvedLeaveOn: () => Promise.resolve({ fullDayOff, halfOff: null, remote: false }),
    isWorkingDay,
  } as unknown as AttendanceContextService;
  const notify = jest.fn(() => { log.push('email'); return Promise.resolve(); });
  const service = new AttendanceCorrectionsService(
    prisma as unknown as PrismaService, context, new CompOffService(prisma as unknown as PrismaService, context, {} as AuditService),
    { correctionDecided: notify } as unknown as AttendanceNotifier, { active: () => Promise.resolve([]) } as unknown as DelegationService,
  );
  return { service, tx, log, notify, isWorkingDay };
}

describe('AttendanceCorrectionsService.decide', () => {
  it('saves the status, record and comp-off in one transaction, then sends the email', async () => {
    const { service, tx, log, isWorkingDay } = setup();
    await service.decide('c1', true, undefined, hr);
    expect(log.filter((l) => !l.startsWith('read'))).toEqual(['status', 'idle', 'breaks', 'record', 'comp-off', 'commit', 'email']);
    expect(tx.attendanceRecord.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { employeeId_date: { employeeId: 'e1', date } } }));
    expect(isWorkingDay).toHaveBeenLastCalledWith(expect.anything(), '2026-12-19', tx);
  });

  it.each(['record', 'comp-off'])('does not commit or send anything when saving the %s fails', async (what) => {
    const { service, tx, log, notify } = setup();
    const target = what === 'record' ? tx.attendanceRecord.upsert : tx.compOff.upsert;
    target.mockRejectedValueOnce(new Error('database down'));
    await expect(service.decide('c1', true, undefined, hr)).rejects.toThrow('database down');
    expect(log).not.toContain('commit');
    expect(notify).not.toHaveBeenCalled();
  });

  it('refuses to approve a day that is approved leave', async () => {
    const { service, log } = setup(1, true);
    await expect(service.decide('c1', true, undefined, hr)).rejects.toThrow('approved leave');
    expect(log).toEqual([]);
  });

  it.each([false, true])('only changes the status when rejecting (on leave: %s)', async (onLeave) => {
    const { service, log } = setup(1, onLeave);
    await service.decide('c1', false, 'No', hr);
    expect(log).toEqual(['status', 'commit', 'email']);
  });

  it('stops when someone else decided it first', async () => {
    const { service, log } = setup(0);
    await expect(service.decide('c1', true, undefined, hr)).rejects.toBeInstanceOf(ConflictException);
    expect(log).toEqual(['status']);
  });
});

describe('AttendanceCorrectionsService.create', () => {
  const dto = { date: '2026-12-18', checkIn: '09:00', checkOut: '18:00', breakMinutes: 0, reason: 'Forgot' };
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-19T12:00:00Z'), doNotFake: ['nextTick', 'setImmediate'] }));
  afterEach(() => jest.useRealTimers());

  function setupCreate(fullDayOff = false) {
    const saved: { date: Date }[] = [];
    let lock = Promise.resolve();
    const correction = {
      count: async () => {
        const found = saved.length;
        await new Promise((done) => setImmediate(done));
        return found;
      },
      create: ({ data }: { data: { date: Date } }) => {
        saved.push(data);
        return Promise.resolve({ id: 'c1', status: 'PENDING', decisionNote: null, decidedAt: null, createdAt: date, employee: { id: 'e1' }, ...data });
      },
    };
    const prisma = {
      attendanceCorrection: correction,
      attendanceRecord: { findUnique: () => Promise.resolve(null) },
      employee: { findUniqueOrThrow: () => Promise.resolve({ startDate: new Date('2026-01-01') }) },
      // The lock is held from the statement that takes it until its transaction ends.
      $transaction: async (run: (tx: unknown) => Promise<unknown>) => {
        let release = () => {};
        const $executeRaw = () => {
          const before = lock;
          lock = new Promise((done) => { release = done; });
          return before;
        };
        try {
          return await run({ attendanceCorrection: correction, $executeRaw });
        } finally {
          release();
        }
      },
    };
    const context = {
      forOrg: () => Promise.resolve({ orgId: 'o1', timezone: 'UTC' }),
      scheduleFor: () => Promise.resolve(DEFAULT_SCHEDULE),
      approvedLeaveOn: () => Promise.resolve({ fullDayOff, halfOff: null, remote: false }),
    } as unknown as AttendanceContextService;
    const service = new AttendanceCorrectionsService(
      prisma as unknown as PrismaService, context, {} as CompOffService,
      { correctionRequested: () => Promise.resolve() } as unknown as AttendanceNotifier, {} as DelegationService,
    );
    return { service, saved };
  }

  it('saves only one of two requests sent at the same moment', async () => {
    const { service, saved } = setupCreate();
    const results = await Promise.allSettled([service.create(hr, dto), service.create(hr, dto)]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(saved).toHaveLength(1);
  });

  it('refuses a day that is approved leave', async () => {
    const { service, saved } = setupCreate(true);
    await expect(service.create(hr, dto)).rejects.toThrow('approved leave');
    expect(saved).toHaveLength(0);
  });
});
