import type { ApprovalLevelStatus, ApprovalStepKind, UserRole } from '@prisma/client';

export const MAX_CHAIN_STEPS = 3;

export type Level = {
  level: number;
  kind: ApprovalStepKind;
  role: UserRole | null;
  userId: string | null;
  autoApprove: boolean;
  status: ApprovalLevelStatus;
  /** Who decided it, for levels already approved. */
  decidedBy?: string | null;
};

/** Level → the user ids who may decide it right now (stand-ins included); empty means nobody. */
export type ApproverMap = Map<number, string[]>;

export type LevelChange = { level: number; status: ApprovalLevelStatus; auto?: boolean };

/**
 * Moves a request past the level just approved by `approverId` (null when nothing was decided yet, e.g. at creation).
 * Levels nobody can decide are skipped. A later level auto-approves once a person has approved an earlier one if it
 * allows auto-approval, or if only people who already approved this request could decide it: one person decides
 * two levels only when nobody else can. `overriders` (HR and super admins) may also decide manager and role levels.
 * Returns the level changes plus whether the request is now fully approved, or still needs a final HR decision
 * because every level was skipped without anyone approving.
 */
export function advance(levels: Level[], approvers: ApproverMap, approverId: string | null, overriders: string[] = []) {
  const changes: LevelChange[] = [];
  let humanApproved = levels.some((l) => l.status === 'APPROVED') || approverId !== null;
  const deciders = new Set(levels.filter((l) => l.status === 'APPROVED' && l.decidedBy).map((l) => l.decidedBy as string));
  if (approverId) deciders.add(approverId);
  for (const l of [...levels].sort((a, b) => a.level - b.level)) {
    if (l.status !== 'WAITING' && l.status !== 'PENDING') continue;
    const who = approvers.get(l.level) ?? [];
    if (humanApproved && l.autoApprove) {
      changes.push({ level: l.level, status: 'APPROVED', auto: true });
      continue;
    }
    if (who.length === 0) {
      changes.push({ level: l.level, status: 'SKIPPED' });
      continue;
    }
    const eligible = l.kind === 'USER' ? who : [...who, ...overriders];
    if (humanApproved && eligible.every((id) => deciders.has(id))) {
      changes.push({ level: l.level, status: 'APPROVED', auto: true });
      continue;
    }
    changes.push({ level: l.level, status: 'PENDING' });
    return { changes, done: false as const, needsFallback: false };
  }
  humanApproved = humanApproved || changes.some((c) => c.status === 'APPROVED');
  return { changes, done: humanApproved, needsFallback: !humanApproved };
}

/** The level waiting for a decision, if any. */
export const currentLevel = (levels: Level[]) => levels.filter((l) => l.status === 'PENDING').sort((a, b) => a.level - b.level)[0] ?? null;

export type ChainStepInput = { kind: ApprovalStepKind; role?: UserRole | null; userId?: string | null; autoApprove?: boolean };

/** Shape rules for a chain definition; returns an error message or null. */
export function chainProblem(steps: ChainStepInput[]): string | null {
  if (steps.length < 1 || steps.length > MAX_CHAIN_STEPS) return `A chain has 1 to ${MAX_CHAIN_STEPS} levels`;
  for (const [i, s] of steps.entries()) {
    if (s.kind === 'ROLE' && (!s.role || s.role === 'EMPLOYEE')) return `Level ${i + 1}: choose an approving role (manager, HR admin or super admin)`;
    if (s.kind === 'USER' && !s.userId) return `Level ${i + 1}: choose who approves`;
    if (i === 0 && s.autoApprove) return 'The first level always needs a person to approve';
  }
  return null;
}
