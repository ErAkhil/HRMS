import type { Prisma } from '@prisma/client';
import { TIME_OFF, approvableBy } from '../leave/leave-scope';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

export const COLLEAGUE_LEAVE_LABEL = 'On leave';

/** Approved time off for the whole org, plus every open or decided request the user made or manages. */
export function calendarLeaves(user: JwtPayload): Prisma.LeaveRequestWhereInput {
  const managed = approvableBy(user);
  return {
    employee: { orgId: user.orgId },
    status: { in: ['APPROVED', 'PENDING', 'REJECTED'] },
    OR: [
      { status: 'APPROVED', ...TIME_OFF },
      ...(user.employeeId ? [{ employeeId: user.employeeId }] : []),
      ...(managed ? [managed] : []),
    ],
  };
}

type LeaveRow = { employeeId: string; leaveType: string; employee: { managerId: string | null } };

/** The real leave type for the user's own leave and people they manage; a generic label for anyone else. */
export function shownLeaveType(user: JwtPayload, leave: LeaveRow): string {
  const isHr = user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN';
  const isOwn = !!user.employeeId && leave.employeeId === user.employeeId;
  const isReport = user.role === 'MANAGER' && !!user.employeeId && leave.employee.managerId === user.employeeId;
  return isHr || isOwn || isReport ? leave.leaveType : COLLEAGUE_LEAVE_LABEL;
}
