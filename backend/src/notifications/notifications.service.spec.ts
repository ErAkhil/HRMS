import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { LeaveApprovalsService } from '../leave/leave-approvals.service';
import { toDate } from '../leave/leave-dates';
import type { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';

type Args = { where: Record<string, unknown> };

function setup(preferences: unknown = null) {
  const leaves = jest.fn<Promise<unknown[]>, [Args]>(() => Promise.resolve([]));
  const tasks = jest.fn<Promise<unknown[]>, [Args]>(() => Promise.resolve([]));
  const reviews = jest.fn(() => Promise.resolve([{ id: 'r1', type: 'PEER', period: 'Q4 2026', createdAt: new Date() }]));
  const findUser = jest.fn(() => Promise.resolve({ preferences }));
  const prisma = {
    user: { findFirst: findUser },
    organization: { findUniqueOrThrow: () => Promise.resolve({ timezone: 'Asia/Kolkata' }) },
    leaveRequest: { findMany: leaves }, task: { findMany: tasks }, performanceReview: { findMany: reviews },
  } as unknown as PrismaService;
  const handover = { fromUserId: 'boss', toUserId: 'u1', createdBy: 'boss' };
  const decidableBy = jest.fn(() => Promise.resolve([{ id: 'waiting-on-me' }]));
  const approvals = { handoversTo: () => Promise.resolve([handover]), decidableBy } as unknown as LeaveApprovalsService;
  return { leaves, tasks, reviews, findUser, decidableBy, handover, service: new NotificationsService(prisma, approvals) };
}
const as = (role: JwtPayload['role']) => ({ sub: 'u1', orgId: 'o1', employeeId: 'e1', role }) as JwtPayload;

describe('NotificationsService', () => {
  it('tells a manager about everything waiting on them, handovers and chains included', async () => {
    const { service, leaves, decidableBy, handover } = setup();
    const user = as('MANAGER');
    await service.getNotifications(user);
    expect(decidableBy).toHaveBeenCalledWith(user, [handover]);
    expect(leaves.mock.calls[0][0].where).toEqual({ employee: { orgId: 'o1' }, status: 'PENDING', OR: [{ id: 'waiting-on-me' }] });
  });

  it('shows HR the whole company, and employees nothing to approve', async () => {
    const hr = setup();
    await hr.service.getNotifications(as('HR_ADMIN'));
    expect(hr.leaves.mock.calls[0][0].where).toEqual({ employee: { orgId: 'o1' }, status: 'PENDING' });
    const employee = setup();
    await employee.service.getNotifications(as('EMPLOYEE'));
    expect(employee.leaves).toHaveBeenCalledTimes(1);
    expect(employee.leaves.mock.calls[0][0].where.employeeId).toBe('e1');
  });

  it.each([['EMPLOYEE', '/performance'], ['MANAGER', '/performance/reviews']] as const)('sends a reviewer who is %s to a page they can open', async (role, href) => {
    const items = await setup().service.getNotifications(as(role));
    expect(items.find((n) => n.id === 'review-r1')?.href).toBe(href);
  });

  it("calls a task overdue by the company's own day", async () => {
    jest.useFakeTimers({ now: new Date('2026-12-22T20:00:00Z') });
    const { service, tasks } = setup();
    await service.getNotifications(as('EMPLOYEE'));
    jest.useRealTimers();
    expect(tasks.mock.calls[0][0].where.dueDate).toEqual({ lt: toDate('2026-12-23') });
  });

  it('shows everything when the person never changed their settings', async () => {
    const { service, leaves, tasks, reviews, findUser } = setup();
    await service.getNotifications(as('MANAGER'));
    expect(findUser).toHaveBeenCalledWith({ where: { id: 'u1', orgId: 'o1' }, select: { preferences: true } });
    expect(leaves).toHaveBeenCalledTimes(2);
    expect(tasks).toHaveBeenCalledTimes(1);
    expect(reviews).toHaveBeenCalledTimes(1);
  });

  it('leaves out each kind the person switched off in Settings', async () => {
    const off = setup({ notifications: { leaveApprovals: false, performanceReviews: false, taskAssignments: false } });
    const items = await off.service.getNotifications(as('MANAGER'));
    expect(off.leaves).not.toHaveBeenCalled();
    expect(off.tasks).not.toHaveBeenCalled();
    expect(off.reviews).not.toHaveBeenCalled();
    expect(items).toEqual([]);
  });

  it('keeps the kinds still switched on', async () => {
    const { service, leaves, tasks, reviews } = setup({ notifications: { leaveApprovals: false } });
    const items = await service.getNotifications(as('MANAGER'));
    expect(leaves).not.toHaveBeenCalled();
    expect(tasks).toHaveBeenCalledTimes(1);
    expect(reviews).toHaveBeenCalledTimes(1);
    expect(items.map((n) => n.id)).toEqual(['review-r1']);
  });
});
