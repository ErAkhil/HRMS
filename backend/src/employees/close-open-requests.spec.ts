import type { Prisma } from '@prisma/client';
import { closeOpenRequests, closedRequestsDetails, LEFT_NOTE } from './close-open-requests';

const mockRelease = jest.fn<unknown, unknown[]>();
const mockLock = jest.fn<unknown, unknown[]>();
const mockClear = jest.fn<unknown, unknown[]>();
jest.mock('../leave/leave-attendance.service', () => ({
  lockLeaveOf: (...args: unknown[]) => mockLock(...args),
  LeaveAttendanceService: jest.fn().mockImplementation(() => ({
    releaseHeldDays: (...args: unknown[]) => mockRelease(...args),
    clearOnLeave: (...args: unknown[]) => mockClear(...args),
  })),
}));

const mockRecount = jest.fn<unknown, unknown[]>();
jest.mock('../leave/leave-recount', () => ({ recountLeave: (...args: unknown[]) => mockRecount(...args) }));

beforeEach(() => { mockRelease.mockReset(); mockLock.mockReset(); mockClear.mockReset(); mockRecount.mockReset(); });

type Row = { id: string; employeeId: string };
function tx(pending: Row[], updated = 1, upcoming: Row[] = [], running: Row[] = []) {
  const leave = (r: { id: string; employeeId: string }) => ({
    ...r, leaveType: 'ANNUAL', startDate: new Date('2027-01-04'), endDate: new Date('2027-01-05'), halfDay: false, halfDayPeriod: null,
  });
  return {
    leaveRequest: {
      findMany: jest.fn().mockResolvedValueOnce(pending.map(leave)).mockResolvedValueOnce(upcoming.map(leave))
        .mockResolvedValueOnce(running.map((r) => ({ ...leave(r), startDate: new Date('2026-12-21'), endDate: new Date('2026-12-30') }))),
      updateMany: jest.fn().mockResolvedValue({ count: updated }),
    },
    organization: { findUnique: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) },
    claim: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
  };
}

type Where = Record<string, unknown> & { startDate?: { gt?: unknown } };
const whereOf = (db: ReturnType<typeof tx>, call: number) => (db.leaveRequest.findMany.mock.calls as [{ where: Where }][])[call][0].where;

describe('closeOpenRequests', () => {
  it('cancels pending leave and rejects pending claims of the leavers, in their company only', async () => {
    const db = tx([{ id: 'l1', employeeId: 'e1' }]);
    const closed = await closeOpenRequests(db as unknown as Prisma.TransactionClient, 'o1', ['e1'], 'hr-user');
    expect(closed).toEqual({ leave: 1, upcoming: 0, shortened: 0, claims: 2 });
    expect(mockLock).toHaveBeenCalledWith(db, 'e1');
    expect(mockRelease).toHaveBeenCalledWith(db, expect.objectContaining({ id: 'l1', orgId: 'o1' }));
    expect(whereOf(db, 0)).toEqual({ employeeId: { in: ['e1'] }, status: 'PENDING', employee: { orgId: 'o1' } });
    expect(db.leaveRequest.updateMany).toHaveBeenCalledWith({
      where: { id: 'l1', status: 'PENDING' },
      data: expect.objectContaining({ status: 'CANCELLED', cancelledBy: 'hr-user', decisionNote: LEFT_NOTE }) as unknown,
    });
    expect(db.claim.updateMany).toHaveBeenCalledWith({
      where: { employeeId: { in: ['e1'] }, status: 'PENDING', employee: { orgId: 'o1' } },
      data: expect.objectContaining({ status: 'REJECTED', reviewedBy: 'hr-user' }) as unknown,
    });
  });

  it('withdraws approved leave that has not started and takes its days off the sheet', async () => {
    const db = tx([], 1, [{ id: 'l2', employeeId: 'e1' }]);
    const closed = await closeOpenRequests(db as unknown as Prisma.TransactionClient, 'o1', ['e1'], 'hr-user');
    expect(closed.upcoming).toBe(1);
    const where = whereOf(db, 1);
    expect(where).toMatchObject({ employeeId: { in: ['e1'] }, status: 'APPROVED', employee: { orgId: 'o1' } });
    expect(where.startDate?.gt).toBeInstanceOf(Date);
    expect(db.leaveRequest.updateMany).toHaveBeenCalledWith({ where: { id: 'l2', status: 'APPROVED' }, data: expect.objectContaining({ status: 'CANCELLED' }) as unknown });
    expect(mockClear).toHaveBeenCalledWith(db, expect.objectContaining({ id: 'l2', orgId: 'o1' }));
  });

  it('withdraws leave starting after the last day, not after today, when the exit gives one', async () => {
    const db = tx([], 1, [{ id: 'l2', employeeId: 'e1' }]);
    await closeOpenRequests(db as unknown as Prisma.TransactionClient, 'o1', ['e1'], 'system', '2026-12-23');
    expect(whereOf(db, 1).startDate).toEqual({ gt: new Date('2026-12-23T00:00:00Z') });
  });

  it('cuts approved leave running past the last day to end on it, recounts it and clears the days after', async () => {
    const db = tx([], 1, [], [{ id: 'l3', employeeId: 'e1' }]);
    const closed = await closeOpenRequests(db as unknown as Prisma.TransactionClient, 'o1', ['e1'], 'system', '2026-12-23');
    expect(closed.shortened).toBe(1);
    const last = new Date('2026-12-23T00:00:00Z');
    expect(whereOf(db, 2)).toEqual({
      employeeId: { in: ['e1'] }, status: 'APPROVED', startDate: { lte: last }, endDate: { gt: last }, employee: { orgId: 'o1' },
    });
    expect(db.leaveRequest.updateMany).toHaveBeenCalledWith({
      where: { id: 'l3', status: 'APPROVED', endDate: new Date('2026-12-30') }, data: { endDate: last },
    });
    expect(mockRecount).toHaveBeenCalledWith(db, 'o1', { id: 'l3' });
    expect(mockClear).toHaveBeenCalledWith(db, expect.objectContaining({
      id: 'l3', orgId: 'o1', startDate: new Date('2026-12-24T00:00:00Z'), endDate: new Date('2026-12-30'),
    }));
    expect(closedRequestsDetails(closed)).toContain('1 approved leave shortened to the last day');
  });

  it('leaves running leave alone when it changed in the meantime', async () => {
    const db = tx([], 0, [], [{ id: 'l3', employeeId: 'e1' }]);
    expect((await closeOpenRequests(db as unknown as Prisma.TransactionClient, 'o1', ['e1'], 'u', '2026-12-23')).shortened).toBe(0);
    expect(mockRecount).not.toHaveBeenCalled();
  });

  it('skips a request decided in the meantime', async () => {
    const db = tx([{ id: 'l1', employeeId: 'e1' }], 0);
    expect((await closeOpenRequests(db as unknown as Prisma.TransactionClient, 'o1', ['e1'], 'u')).leave).toBe(0);
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it('does nothing for nobody', async () => {
    const db = tx([]);
    expect(await closeOpenRequests(db as unknown as Prisma.TransactionClient, 'o1', [], 'u')).toEqual({ leave: 0, upcoming: 0, shortened: 0, claims: 0 });
    expect(db.claim.updateMany).not.toHaveBeenCalled();
  });
});

describe('closedRequestsDetails', () => {
  it('names what was closed', () => {
    expect(closedRequestsDetails({ leave: 1, claims: 2 })).toBe('1 pending leave request cancelled, 2 pending claims rejected');
    expect(closedRequestsDetails({ leave: 0, claims: 0 })).toBeNull();
    expect(closedRequestsDetails({ leave: 0, upcoming: 2, claims: 0 })).toBe('2 approved upcoming leaves withdrawn');
  });
});
