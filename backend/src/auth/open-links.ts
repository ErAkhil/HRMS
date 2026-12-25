import type { PrismaService } from '../prisma/prisma.service';

/** Writes that close a person's open reset links and invitations; run them with the password change. */
export function closeOpenLinks(prisma: Pick<PrismaService, 'passwordResetToken' | 'invitation'>, userId: string, now = new Date()) {
  return [
    prisma.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } }),
    prisma.invitation.updateMany({ where: { userId, acceptedAt: null, revokedAt: null }, data: { revokedAt: now } }),
  ];
}
