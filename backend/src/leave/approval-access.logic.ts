import type { ApprovalStepKind } from '@prisma/client';

/** Who a level names (base) and who may decide it including active stand-ins (all); the requester is never in either. */
export type LevelPeople = { kind: ApprovalStepKind; base: string[]; all: string[] };

export type AccessInput = {
  userId: string;
  /** The caller holds an active HR/super admin role. */
  isAdmin: boolean;
  requesterUserId: string | null;
  requesterActive: boolean;
  /** The level waiting for a decision; null with `chained` means every level was skipped and HR decides. */
  current: LevelPeople | null;
  chained: boolean;
  /** Without a chain: the manager and every admin, with stand-ins. */
  legacy: string[];
  /** Active HR and super admins. */
  admins: string[];
  /** Who approved the earlier levels of this request. */
  priorDeciders: string[];
  /** `admins` holds every admin of the company, so "nobody else" can be trusted. */
  complete: boolean;
};

export type AccessReason = 'inactive' | 'own' | 'decided-earlier' | 'named' | 'not-approver';

/**
 * Everyone who may decide the request at this point. A named level is decided by that person or their stand-in;
 * HR steps in only when the named person can't approve any more. Manager and role levels can also be decided by HR.
 */
export function eligibleDeciders(i: Pick<AccessInput, 'current' | 'chained' | 'legacy' | 'admins' | 'requesterUserId'>) {
  let ids: string[];
  if (!i.chained) ids = i.legacy;
  else if (!i.current) ids = i.admins;
  else if (i.current.kind === 'USER') ids = i.current.base.length ? i.current.all : i.admins;
  else ids = [...i.current.all, ...i.admins];
  return [...new Set(ids)].filter((id) => id !== i.requesterUserId);
}

/** Whether the caller may decide now, and if not, why. One person never decides two levels unless nobody else can. */
export function accessDecision(i: AccessInput): { canDecide: boolean; reason: AccessReason | null } {
  if (!i.requesterActive) return { canDecide: false, reason: 'inactive' };
  const eligible = eligibleDeciders(i);
  if (i.userId === i.requesterUserId) {
    // Self-approval only for an admin nobody else can stand in for, e.g. the only admin of a company.
    const alone = i.isAdmin && i.complete && eligible.length === 0;
    return alone ? { canDecide: true, reason: null } : { canDecide: false, reason: 'own' };
  }
  if (!eligible.includes(i.userId)) {
    return { canDecide: false, reason: i.chained && i.current?.kind === 'USER' && i.current.base.length ? 'named' : 'not-approver' };
  }
  if (i.priorDeciders.includes(i.userId) && eligible.some((id) => !i.priorDeciders.includes(id))) {
    return { canDecide: false, reason: 'decided-earlier' };
  }
  return { canDecide: true, reason: null };
}
