import type { LeaveApproval, UserRole } from '@prisma/client';
import { currentLevel } from './approval-routing.logic';

type Named = { byId: ReadonlyMap<string, { name: string }> };
type Viewed = { status: string; approvals: LeaveApproval[] };

const ROLE_LABEL: Record<UserRole, string> = { EMPLOYEE: 'Employee', MANAGER: 'A manager', HR_ADMIN: 'HR admin', SUPER_ADMIN: 'Super admin' };

export function levelLabel(l: Pick<LeaveApproval, 'kind' | 'role' | 'userId'>, p: Named) {
  if (l.kind === 'MANAGER') return 'Manager';
  if (l.kind === 'ROLE') return l.role ? ROLE_LABEL[l.role] : 'Role';
  return (l.userId && p.byId.get(l.userId)?.name) ?? 'Named approver';
}

/** What the UI shows about routing: can you decide, who is it waiting on, and who decided what so far. */
export function describeRouting(req: Viewed, access: { canDecide: boolean; coveringFor: string | null }, p: Named) {
  const name = (id: string | null) => (id ? p.byId.get(id)?.name ?? 'Former user' : null);
  const cur = currentLevel(req.approvals);
  const sorted = [...req.approvals].sort((x, y) => x.level - y.level);
  return {
    canDecide: access.canDecide,
    coveringFor: name(access.coveringFor),
    level: cur?.level ?? null,
    totalLevels: sorted.length,
    waitingOn: req.status !== 'PENDING' ? null : cur ? levelLabel(cur, p) : req.approvals.length ? 'HR admin' : null,
    trail: sorted.map((l) => ({
      level: l.level,
      label: levelLabel(l, p),
      status: l.status,
      decidedBy: name(l.decidedBy),
      onBehalfOf: name(l.onBehalfOf),
      decidedAt: l.decidedAt?.toISOString() ?? null,
      note: l.note,
      auto: l.auto,
    })),
  };
}
