import { BadRequestException } from '@nestjs/common';
import type { LeaveType } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { addDays, toDate, todayIn } from './leave-dates';
import type { LeaveOrgContext } from './leave-settings.service';
import { LeaveRulesService, type LeaveDraft } from './leave-rules.service';
import { LeaveService } from './leave.service';

const today = todayIn('UTC');
const yesterday = addDays(today, -1);
const policy = (leaveType: LeaveType) => ({ leaveType, active: true, unlimited: true, label: leaveType });
const ctx = {
  timezone: 'UTC',
  workDays: [0, 1, 2, 3, 4, 5, 6],
  leaveBackdateDays: 30,
  leaveAheadDays: 90,
  advanced: false,
  policies: { SICK: policy('SICK'), WORK_FROM_HOME: policy('WORK_FROM_HOME') },
} as unknown as LeaveOrgContext;

/** Evaluates a request by someone who joined `joined` and clocked in on `clockedIn` (if any). */
function evaluate(draft: LeaveDraft, opts: { joined?: string; clockedIn?: string } = {}) {
  const findFirst = jest.fn().mockResolvedValue(opts.clockedIn ? { date: toDate(opts.clockedIn) } : null);
  const db = {
    employee: { findFirst: jest.fn().mockResolvedValue({ startDate: toDate(opts.joined ?? '2020-01-01'), endDate: null }) },
    holiday: { findMany: jest.fn().mockResolvedValue([]) },
    leaveRequest: { findMany: jest.fn().mockResolvedValue([]) },
    attendanceRecord: { findFirst },
  };
  const rules = new LeaveRulesService(db as never, {} as never);
  return { run: () => rules.evaluate(draft, 'e1', 'o1', ctx, db as never), findFirst };
}

describe('leave on a day the person clocked in', () => {
  it('refuses a full day off on a day with a clock-in', async () => {
    const { run, findFirst } = evaluate({ leaveType: 'SICK', startDate: yesterday, endDate: yesterday }, { clockedIn: yesterday });
    await expect(run()).rejects.toThrow(`You clocked in on ${yesterday}. Ask for an attendance correction first.`);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ employeeId: 'e1', checkIn: { not: null } }) as unknown }));
  });

  it('allows a half day, which still expects a clock-in for the other half', async () => {
    const { run, findFirst } = evaluate({ leaveType: 'SICK', startDate: yesterday, endDate: yesterday, halfDay: true, halfDayPeriod: 'FIRST' }, { clockedIn: yesterday });
    await expect(run()).resolves.toMatchObject({ days: 0.5 });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('allows work from home, which is worked', async () => {
    const { run, findFirst } = evaluate({ leaveType: 'WORK_FROM_HOME', startDate: today, endDate: today }, { clockedIn: today });
    await expect(run()).resolves.toMatchObject({ days: 1 });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('refuses leave from before the start date', async () => {
    const { run } = evaluate({ leaveType: 'SICK', startDate: yesterday, endDate: yesterday }, { joined: today });
    await expect(run()).rejects.toThrow(`Leave can't start before your start date (${today})`);
  });
});

describe('approving leave on a day the person clocked in', () => {
  const hr = { sub: 'hr', orgId: 'o1', employeeId: 'e-hr', role: 'HR_ADMIN' } as JwtPayload;
  const request = {
    id: 'l1', employeeId: 'e1', status: 'PENDING', leaveType: 'SICK', halfDay: false, halfDayPeriod: null,
    startDate: toDate(yesterday), endDate: toDate(yesterday), days: 1, createdAt: new Date(), updatedAt: new Date(),
    employee: { managerId: null, isActive: true }, approvals: [],
  };

  /** `worked` answers firstWorkedDay: first the check before the transaction, then the one inside it. */
  function setup(worked: (string | null)[]) {
    const tx = { marker: 'tx' };
    const firstWorkedDay = jest.fn();
    for (const w of worked) firstWorkedDay.mockResolvedValueOnce(w);
    const markOnLeave = jest.fn();
    const decide = jest.fn((_r: unknown, _u: unknown, _s: unknown, _n: unknown, _p: unknown, _c: unknown, onFinal: (t: unknown, d: unknown) => Promise<void>) =>
      onFinal(tx, { ...request, status: 'APPROVED' }).then(() => ({ ...request, status: 'APPROVED' })));
    const approvals = {
      approversOf: () => Promise.resolve({}),
      access: () => ({ canDecide: true, level: null, coveringFor: null }),
      decide,
    };
    const prisma = {
      leaveRequest: { findFirst: jest.fn().mockResolvedValue(request) },
      employee: { findUnique: jest.fn().mockResolvedValue({ firstName: 'H', lastName: 'R' }) },
    };
    const notify = { decided: jest.fn().mockResolvedValue(undefined) };
    const none = {} as never;
    const service = new LeaveService(prisma as never, none, none, { firstWorkedDay } as never, { markOnLeave } as never, notify as never, approvals as never);
    return { service, firstWorkedDay, decide, markOnLeave, tx };
  }

  it('refuses before opening the transaction', async () => {
    const { service, decide } = setup([yesterday]);
    const err = await service.approveLeave('l1', hr).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(String(err)).toContain(`This employee clocked in on ${yesterday}`);
    expect(decide).not.toHaveBeenCalled();
  });

  it('checks again inside the transaction and marks nothing when a clock-in landed meanwhile', async () => {
    const { service, firstWorkedDay, markOnLeave, tx } = setup([null, yesterday]);
    await expect(service.approveLeave('l1', hr)).rejects.toThrow(`This employee clocked in on ${yesterday}`);
    expect(firstWorkedDay).toHaveBeenLastCalledWith('e1', yesterday, yesterday, tx);
    expect(markOnLeave).not.toHaveBeenCalled();
  });

  it('marks the leave when nobody clocked in', async () => {
    const { service, markOnLeave } = setup([null, null]);
    await expect(service.approveLeave('l1', hr)).resolves.toMatchObject({ status: 'APPROVED', final: true });
    expect(markOnLeave).toHaveBeenCalled();
  });
});
