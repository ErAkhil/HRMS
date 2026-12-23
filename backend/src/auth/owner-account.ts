import { BadRequestException } from '@nestjs/common';
import type { Prisma, UserRole } from '@prisma/client';

/** The platform owner's login. Databases seeded before the rename still use the old address. */
const OWNER_EMAILS = ['akhil@monja.com', 'admin@monja.com', 'admin@unikove.com'];

export const OWNER_PROTECTED = 'This is the platform owner account. It cannot be changed or deactivated';

/** The role is part of the test so that registering the address elsewhere doesn't create a protected account. */
export function isOwnerAccount(user: { email: string; role: UserRole }) {
  return user.role === 'SUPER_ADMIN' && OWNER_EMAILS.includes(user.email.toLowerCase());
}

/** Owner protection follows the address, so nobody may claim a free one: it would create a second untouchable account. */
export function refuseOwnerEmail(email: string) {
  if (OWNER_EMAILS.includes(email.trim().toLowerCase())) throw new BadRequestException('This email address is reserved for the platform owner');
}

export const OWNER_ACCOUNT: Prisma.UserWhereInput = { role: 'SUPER_ADMIN', email: { in: OWNER_EMAILS } };
