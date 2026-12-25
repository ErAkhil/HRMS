import type { MailService } from '../mail/mail.service';
import type { PrismaService } from '../prisma/prisma.service';
import { LeaveNotifier } from './leave-notifier.service';

const leave = {
  id: 'l1', employeeId: 'e1', leaveType: 'ANNUAL' as const, startDate: new Date('2026-12-28'), endDate: new Date('2026-12-29'),
  days: 2, halfDay: false, halfDayPeriod: null, reason: 'Trip',
};
const off = { notifications: { leaveApprovals: false } };

function setup(users: { email: string; preferences: unknown }[], hrEmail: string | null = 'hr@acme.test') {
  const findUsers = jest.fn<Promise<typeof users>, [unknown]>(() => Promise.resolve(users));
  const send = jest.fn<Promise<void>, [Record<string, unknown>]>(() => Promise.resolve());
  const prisma = {
    employee: {
      findUnique: () => Promise.resolve({ orgId: 'o1', firstName: 'Asha', lastName: 'Rao', email: 'asha@acme.test', org: { hrEmail } }),
    },
    user: { findMany: findUsers },
  } as unknown as PrismaService;
  const mail = { send, appUrl: 'https://app.test' } as unknown as MailService;
  return { findUsers, send, notifier: new LeaveNotifier(prisma, mail) };
}

describe('LeaveNotifier respects "Leave approvals" in Settings', () => {
  it('looks every approver up in one query and skips those who switched it off', async () => {
    const { notifier, findUsers, send } = setup([
      { email: 'Boss@acme.test', preferences: off },
      { email: 'lead@acme.test', preferences: null },
    ]);
    await notifier.requested(leave, ['boss@acme.test', 'lead@acme.test', 'nouser@acme.test']);
    expect(findUsers).toHaveBeenCalledTimes(1);
    expect(findUsers.mock.calls[0][0]).toEqual({
      where: { orgId: 'o1', email: { in: ['boss@acme.test', 'lead@acme.test', 'nouser@acme.test'], mode: 'insensitive' } },
      select: { email: true, preferences: true },
    });
    expect(send.mock.calls[0][0]).toMatchObject({ to: ['lead@acme.test', 'nouser@acme.test'], cc: ['hr@acme.test'] });
  });

  it('still tells the HR inbox when every approver switched it off', async () => {
    const { notifier, send } = setup([{ email: 'boss@acme.test', preferences: off }]);
    await notifier.requested(leave, ['boss@acme.test']);
    expect(send.mock.calls[0][0]).toMatchObject({ to: ['hr@acme.test'], cc: undefined });
  });

  it('sends nothing when nobody is left to tell', async () => {
    const { notifier, send } = setup([{ email: 'boss@acme.test', preferences: off }], null);
    await notifier.requested(leave, ['boss@acme.test']);
    expect(send).not.toHaveBeenCalled();
  });

  it('skips the decision email for an employee who switched it off', async () => {
    const quiet = setup([{ email: 'asha@acme.test', preferences: off }]);
    await quiet.notifier.decided(leave, 'APPROVED', 'Boss');
    expect(quiet.send).not.toHaveBeenCalled();
    const normal = setup([]);
    await normal.notifier.decided(leave, 'APPROVED', 'Boss');
    expect(normal.send.mock.calls[0][0]).toMatchObject({ to: 'asha@acme.test', event: 'leave.approved' });
  });

  it('skips cancellation emails to people who switched it off', async () => {
    const { notifier, send } = setup([{ email: 'asha@acme.test', preferences: off }]);
    await notifier.cancelled(leave, null, 'HR');
    expect(send).not.toHaveBeenCalled();
  });
});
