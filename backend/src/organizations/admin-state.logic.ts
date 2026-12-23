import type { UserRole } from '@prisma/client';

/** 'waiting': the company has HR admins, but none of them ever got in. */
export type AdminState = 'none' | 'waiting' | 'active';

/** From the company's active admins. A super admin always counts as running it, so nobody can replace one from outside. */
export function adminState(admins: readonly { role: UserRole; lastLoginAt: Date | null }[]): AdminState {
  if (!admins.length) return 'none';
  return admins.some((a) => a.role === 'SUPER_ADMIN' || a.lastLoginAt) ? 'active' : 'waiting';
}
