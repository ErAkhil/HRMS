import type { UserRole } from '@prisma/client';
import type { MailService } from '../mail/mail.service';
import type { PrismaService } from '../prisma/prisma.service';
import { AttendanceNotifier } from '../attendance/attendance-notifier.service';
import type { DelegationService, Handover } from './delegation.service';
import { LeaveApprovalsService } from './leave-approvals.service';

type Staff = [id: string, role: UserRole, active?: boolean];

/** User `x` has the employee record `e-x`. */
function setup(staff: Staff[], handovers: Handover[] = [], managerId: string | null = null) {
  const users = staff.map(([id, role, isActive = true]) => ({
    id, role, isActive, email: `${id}@x.com`, employee: { id: `e-${id}`, firstName: id, lastName: 'X', isActive },
  }));
  const prisma = {
    user: { findMany: () => Promise.resolve(users) },
    employee: {
      findUniqueOrThrow: () => Promise.resolve({ managerId }),
      findUnique: () => Promise.resolve({ orgId: 'o1', firstName: 'W', lastName: 'X', email: 'w@x.com', managerId, org: { hrEmail: null } }),
    },
  } as unknown as PrismaService;
  const active = () => Promise.resolve(handovers);
  const approvals = new LeaveApprovalsService(prisma, {} as never, {} as never, { active } as unknown as DelegationService);
  return { approvals, prisma };
}
const W: Staff = ['w', 'EMPLOYEE'];
const HR: Staff = ['hr', 'HR_ADMIN'];
const OWNER: Staff = ['owner', 'SUPER_ADMIN'];
const handover = { fromUserId: 'boss', toUserId: 'stand', createdBy: 'boss' };

describe('who is told about a request without a chain', () => {
  it.each<[string, Staff[], Handover[], string | null, string[]]>([
    ['the manager, not all of HR', [W, HR, ['boss', 'MANAGER']], [], 'e-boss', ['boss']],
    ['the manager and their stand-in', [W, HR, ['boss', 'MANAGER'], ['stand', 'MANAGER']], [handover], 'e-boss', ['boss', 'stand']],
    ['HR when the manager holds no approving role', [W, HR, ['boss', 'EMPLOYEE']], [], 'e-boss', ['hr']],
    ['HR when the manager has left', [W, HR, ['boss', 'MANAGER', false]], [], 'e-boss', ['hr']],
    ['HR when there is no manager', [W, HR, OWNER], [], null, ['hr']],
    ['a super admin when there is no HR', [W, OWNER], [], null, ['owner']],
  ])('is %s', async (_name, staff, handovers, managerId, expected) => {
    const { approvals } = setup(staff, handovers, managerId);
    const emails = expected.map((id) => `${id}@x.com`);
    expect(await approvals.managerOrHr('o1', 'e-w', managerId)).toEqual(emails);
    const request = { id: 'r1', employeeId: 'e-w', status: 'PENDING' as const, employee: { managerId }, approvals: [] };
    expect(approvals.waitingOn(request, await approvals.approversOf('o1', request))).toEqual(emails);
  });

  it('is never the requester', async () => {
    expect(await setup([HR, OWNER]).approvals.managerOrHr('o1', 'e-hr', null)).toEqual(['owner@x.com']);
  });

  it('includes stand-ins for corrections but not for idle time, which a handover does not cover', async () => {
    const { approvals, prisma } = setup([W, HR, ['boss', 'MANAGER'], ['stand', 'MANAGER']], [handover], 'e-boss');
    const send = jest.fn<Promise<void>, [{ to: string[] }]>(() => Promise.resolve());
    const notifier = new AttendanceNotifier(prisma, { send, appUrl: '' } as unknown as MailService, approvals);
    await notifier.correctionRequested({ employeeId: 'e-w', date: '2026-12-21', checkIn: '09:00', checkOut: '18:00', reason: 'x' });
    await notifier.idleAlert('e-w', '2026-12-21', 'SKIPPED', 30);
    expect(send.mock.calls.map(([mail]) => mail.to)).toEqual([['boss@x.com', 'stand@x.com'], ['boss@x.com']]);
  });
});

describe('whether anyone else can decide', () => {
  const chainTo = (userId: string) => [{ position: 1, kind: 'USER', role: null, userId, autoApprove: false }];

  it.each<[string, Staff[], string | null, boolean]>([
    ['a sole HR admin', [HR, W], null, false],
    ['a sole HR admin whose manager cannot approve', [HR, W], 'e-w', false],
    ['an HR admin with a manager', [HR, ['boss', 'MANAGER']], 'e-boss', true],
    ['an HR admin beside a super admin', [HR, OWNER], null, true],
  ])('%s', async (_name, staff, managerId, expected) => {
    expect(await setup(staff, [], managerId).approvals.someoneElseDecides('o1', 'e-hr', null)).toBe(expected);
  });

  it('follows the chain when there is one', async () => {
    const { approvals } = setup([HR, ['boss', 'MANAGER']]);
    const people = await approvals.approversOf('o1', { employeeId: 'e-hr', employee: { managerId: null }, approvals: [] });
    const chain = (userId: string) => ({ steps: chainTo(userId), managerId: null, people }) as never;
    expect(await approvals.someoneElseDecides('o1', 'e-hr', chain('boss'))).toBe(true);
    expect(await approvals.someoneElseDecides('o1', 'e-hr', chain('hr'))).toBe(false);
  });
});
