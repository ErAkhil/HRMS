import type { Prisma } from "@prisma/client";
import { advance, currentLevel, type ApproverMap, type Level, type LevelChange } from "../../src/leave/approval-routing.logic";
import { demoId } from "./context";
import type { ChainStep, TimeEmp, TimeOrg } from "./time-data";
import type { PlannedLeave } from "./time-leave-plan";
import { adminUsers, firstApprover, hoursLater, isApprover, managerUser } from "./time-util";

type ApprovalRow = Prisma.LeaveApprovalCreateManyInput;

/** Who may decide one level, the way leave-approvals.service resolve() reads it (stand-ins left out). */
function resolve(t: TimeOrg, e: TimeEmp, l: Pick<ChainStep, "kind" | "role" | "userId">): string[] {
  let base: string[];
  if (l.kind === "MANAGER") base = [managerUser(t, e)].filter((id): id is string => !!id);
  else if (l.kind === "USER") base = isApprover(t, l.userId) && l.userId ? [l.userId] : [];
  else base = [...t.users.entries()].filter(([, u]) => u.role === l.role).map(([id]) => id);
  return base.filter((id) => id !== e.userId);
}

const apply = (levels: Level[], changes: LevelChange[], autoAt: Map<number, boolean>) => {
  for (const c of changes) {
    const l = levels.find((x) => x.level === c.level);
    if (!l) continue;
    l.status = c.status;
    if (c.auto) autoAt.set(c.level, true);
  }
};

/**
 * The approval trail of one request and who made the final decision. Requests without a chain (or below PRO)
 * follow the plain rule: one decision by the manager, else HR, else a super admin, with no level rows.
 */
export function routeLeave(
  t: TimeOrg, e: TimeEmp, leave: PlannedLeave, now: Date, opts: { partial: boolean; note: string | null },
): { approvals: ApprovalRow[]; decidedBy: string | null; decidedAt: Date | null } {
  if (leave.auto) return { approvals: [], decidedBy: null, decidedAt: leave.decidedAt };
  const steps = t.advanced ? (e.chainId ? t.chains.get(e.chainId) : undefined) ?? t.defaultChain : null;
  const finalStatus = leave.status;
  if (!steps?.length) {
    const decidedBy = finalStatus === "APPROVED" || finalStatus === "REJECTED" ? firstApprover(t, e) : null;
    return { approvals: [], decidedBy, decidedAt: leave.decidedAt };
  }

  const levels: Level[] = steps.map((s) => ({ level: s.position, kind: s.kind, role: s.role, userId: s.userId, autoApprove: s.autoApprove, status: "WAITING" }));
  const approvers: ApproverMap = new Map(levels.map((l) => [l.level, resolve(t, e, l)]));
  const overriders = adminUsers(t, e.userId);
  const autoAt = new Map<number, boolean>();
  const decided = new Map<number, { by: string; at: Date }>();
  apply(levels, advance(levels, approvers, null).changes, autoAt);

  const state = { at: leave.createdAt, lastBy: null as string | null };
  const decideCurrent = (status: "APPROVED" | "REJECTED") => {
    const cur = currentLevel(levels);
    if (!cur) return false;
    const who = cur.kind === "USER" ? approvers.get(cur.level) ?? [] : [...(approvers.get(cur.level) ?? []), ...overriders];
    const prior = new Set([...decided.values()].map((d) => d.by));
    const by = who.find((id) => !prior.has(id)) ?? who[0];
    if (!by) return false;
    state.at = hoursLater(state.at, 2 + (cur.level % 3) * 3, now);
    cur.status = status;
    cur.decidedBy = by;
    decided.set(cur.level, { by, at: state.at });
    state.lastBy = by;
    if (status === "APPROVED") {
      const next = advance(levels, approvers, by, overriders);
      apply(levels, next.changes, autoAt);
      return !next.done;
    }
    return false;
  };

  if (finalStatus === "APPROVED") {
    for (let i = 0; i < 3 && decideCurrent("APPROVED"); i++);
    state.lastBy = state.lastBy ?? firstApprover(t, e);
  } else if (finalStatus === "REJECTED") {
    decideCurrent("REJECTED");
    state.lastBy = state.lastBy ?? firstApprover(t, e);
  } else if (finalStatus === "PENDING" && levels.length > 1 && opts.partial) {
    // Part-way through a chain: the first level said yes and the request now waits on the next one.
    const snapshot = levels.map((l) => ({ ...l }));
    const moreToGo = decideCurrent("APPROVED");
    if (!moreToGo) {
      levels.splice(0, levels.length, ...snapshot);
      decided.clear();
      autoAt.clear();
    }
  }

  const approvals = levels.map((l): ApprovalRow => {
    const d = decided.get(l.level);
    const auto = autoAt.get(l.level) ?? false;
    return {
      id: demoId("lappr", leave.id, l.level), leaveRequestId: leave.id, level: l.level, kind: l.kind, role: l.role, userId: l.userId,
      autoApprove: l.autoApprove, status: l.status, decidedBy: d?.by ?? null, decidedAt: d?.at ?? (auto ? state.at : null), auto,
      note: d ? opts.note : null,
    };
  });
  const final = finalStatus === "APPROVED" || finalStatus === "REJECTED";
  return { approvals, decidedBy: final ? state.lastBy : null, decidedAt: final ? (decided.size ? state.at : leave.decidedAt) : null };
}
