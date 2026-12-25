import type { Prisma, UserRole } from '@prisma/client';
import type { Handover } from './delegation.service';
import type { LeaveRequestsQueryDto } from './dto/leave-requests-query.dto';
import { toDate, type DayKey } from './leave-dates';

type Approver = { role: UserRole; isActive: boolean; employeeId: string | null };

/**
 * Database form of LeaveApprovalsService.access() for someone who isn't an admin: the pending requests they may
 * decide themselves or as a stand-in. The two must always agree, or paging loses or leaks requests;
 * leave-requests.spec.ts compares them. `byId` needs the user plus the giver and the creator of each handover.
 */
export function decidableWhere(userId: string, byId: ReadonlyMap<string, Approver>, handovers: Handover[]): Prisma.LeaveRequestWhereInput[] {
  // A stand-in who has since lost their approving role or left decides nothing for anyone.
  const self = byId.get(userId);
  if (!self?.isActive || self.role === 'EMPLOYEE') return [];
  const routes = [
    { as: userId, notFrom: [userId] },
    // A requester can't route their own request to someone they picked.
    ...handovers.filter((h) => h.toUserId === userId).map((h) => ({ as: h.fromUserId, notFrom: [userId, h.fromUserId, h.createdBy] })),
  ];
  return routes.flatMap(({ as, notFrom }) => {
    const approver = byId.get(as);
    if (!approver?.isActive || approver.role === 'EMPLOYEE') return [];
    const { role, employeeId } = approver;
    const isAdmin = role === 'HR_ADMIN' || role === 'SUPER_ADMIN';
    const reports: Prisma.LeaveRequestWhereInput[] = employeeId ? [{ employee: { managerId: employeeId } }] : [];
    const unrouted: Prisma.LeaveRequestWhereInput[] = isAdmin ? [{}] : reports;
    // A chain never has more than one PENDING level, so "some" finds the current one.
    return [{
      status: 'PENDING',
      employeeId: { notIn: notFrom.flatMap((id) => byId.get(id)?.employeeId ?? []) },
      // Whoever approved an earlier level leaves the next one to someone else.
      NOT: { approvals: { some: { status: 'APPROVED', decidedBy: userId } } },
      OR: [
        { approvals: { some: { status: 'PENDING', OR: [{ kind: 'USER', userId: as }, { kind: 'ROLE', role }] } } },
        ...reports.map((r) => ({ ...r, approvals: { some: { status: 'PENDING' as const, kind: 'MANAGER' as const } } })),
        ...unrouted.map((r) => ({ ...r, approvals: { none: {} } })),
      ],
    }];
  });
}

/** The list's filters, to combine with the caller's reach using AND. */
export function listFilters({ status, view, leaveType, search }: LeaveRequestsQueryDto, today: DayKey): Prisma.LeaveRequestWhereInput[] {
  const filters: Prisma.LeaveRequestWhereInput[] = [];
  if (status && status !== 'All') filters.push({ status });
  if (leaveType) filters.push({ leaveType });
  if (view === 'open') filters.push({ OR: [{ status: 'PENDING' }, { status: 'APPROVED', endDate: { gte: toDate(today) } }] });
  if (view === 'history') filters.push({ OR: [{ status: { in: ['REJECTED', 'CANCELLED'] } }, { status: 'APPROVED', endDate: { lt: toDate(today) } }] });
  for (const word of search?.trim().split(/\s+/).filter(Boolean) ?? []) {
    const contains = { contains: word, mode: 'insensitive' as const };
    filters.push({ OR: [{ employee: { firstName: contains } }, { employee: { lastName: contains } }, { reason: contains }] });
  }
  return filters;
}
