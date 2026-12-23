import type { AssetStatus } from '@prisma/client';

/** Statuses HR may set by hand; ASSIGNED is only reached by assigning to someone. */
export const SETTABLE_STATUSES = ['AVAILABLE', 'IN_REPAIR', 'RETIRED', 'LOST'] as const;
export type SettableStatus = (typeof SETTABLE_STATUSES)[number];

/** Why the status change is refused, or null when it may go ahead. */
export function statusChangeRefusal(current: AssetStatus, next: SettableStatus): string | null {
  if (current === 'ASSIGNED') return 'Return the asset from its holder before changing its status';
  if (current === next) return `Asset is already ${label(next)}`;
  return null;
}

/** Why the asset can't be handed out, or null when it can. */
export function assignRefusal(current: AssetStatus): string | null {
  if (current === 'AVAILABLE') return null;
  if (current === 'ASSIGNED') return 'Asset is already assigned; return it first';
  return `Asset is ${label(current)} and can't be assigned`;
}

export function returnRefusal(current: AssetStatus): string | null {
  return current === 'ASSIGNED' ? null : 'Asset is not assigned to anyone';
}

/** An asset still with someone who has left must be recovered. */
export function heldByFormer(asset: { status: AssetStatus; assignedTo: { isActive: boolean } | null }): boolean {
  return asset.status === 'ASSIGNED' && !!asset.assignedTo && !asset.assignedTo.isActive;
}

const label = (status: AssetStatus) => status.toLowerCase().replace('_', ' ');
