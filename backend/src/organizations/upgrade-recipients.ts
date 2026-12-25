import type { Prisma, UserRole } from '@prisma/client';
import { OWNER_ACCOUNT, isOwnerAccount } from '../auth/owner-account';

/**
 * Who hears about a plan upgrade request: the company's own active admins and the platform owner. Any SUPER_ADMIN
 * can manage plans, but a super admin of another company is a customer, not platform staff.
 */
export function upgradeRecipients(orgId: string): Prisma.UserWhereInput {
  return { isActive: true, OR: [{ orgId, role: { in: ['HR_ADMIN', 'SUPER_ADMIN'] } }, OWNER_ACCOUNT] };
}

/** The owner's address goes outside the company's email log; the company's own admins go in it. */
export function splitRecipients(users: { email: string; orgId: string; role: UserRole }[], orgId: string) {
  const owners = users.filter((u) => isOwnerAccount(u)).map((u) => u.email);
  const own = users.filter((u) => u.orgId === orgId && !isOwnerAccount(u)).map((u) => u.email);
  return { owners, own };
}
