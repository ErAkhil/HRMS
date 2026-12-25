import { BadRequestException, Injectable } from '@nestjs/common';
import { hash } from '../common/utils/password-hash';
import { PrismaService } from '../prisma/prisma.service';
import { SessionStateService } from '../auth/session-state.service';
import { validatePasswordStrength } from '../common/utils/password-validator';
import { hashToken, openInvitation } from './invitation.logic';

export const INVALID_INVITATION = 'This invitation link is invalid or has expired. Ask your HR admin to send a new one.';

/** The signed-out half: someone opening the emailed link. */
@Injectable()
export class InvitationAcceptService {
  constructor(private readonly prisma: PrismaService, private readonly sessions: SessionStateService) {}

  private async usable(token: string) {
    const inv = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
      select: {
        id: true, userId: true, acceptedAt: true, revokedAt: true, expiresAt: true,
        user: { select: { email: true, isActive: true, lastLoginAt: true, employee: { select: { firstName: true } } } },
        org: { select: { name: true } },
      },
    });
    if (!inv || inv.acceptedAt || inv.revokedAt || inv.expiresAt <= new Date()) return null;
    // Someone who already signed in chose a password; an old link must not replace it.
    if (!inv.user.isActive || inv.user.lastLoginAt) return null;
    return inv;
  }

  /** Says nothing about why a link is unusable, so a guessed token reveals nothing. */
  async check(token: string) {
    const inv = await this.usable(token);
    if (!inv) return { valid: false as const };
    return { valid: true as const, email: inv.user.email, firstName: inv.user.employee?.firstName ?? null, companyName: inv.org.name };
  }

  async accept(token: string, password: string) {
    const strength = validatePasswordStrength(password);
    if (!strength.isValid) throw new BadRequestException({ message: 'Password does not meet strength requirements', errors: strength.errors });
    const inv = await this.usable(token);
    if (!inv) throw new BadRequestException(INVALID_INVITATION);

    const passwordHash = await hash(password, 12);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      // Claiming the row first means two tabs submitting the same link can't both set a password.
      const claimed = await tx.invitation.updateMany({ where: { id: inv.id, ...openInvitation(now) }, data: { acceptedAt: now } });
      if (!claimed.count) throw new BadRequestException(INVALID_INVITATION);
      const updated = await tx.user.updateMany({
        where: { id: inv.userId, isActive: true, lastLoginAt: null },
        data: { passwordHash, mustChangePassword: false, passwordChangedAt: now, tokenVersion: { increment: 1 } },
      });
      if (!updated.count) throw new BadRequestException(INVALID_INVITATION);
      await tx.invitation.updateMany({ where: { userId: inv.userId, id: { not: inv.id }, acceptedAt: null, revokedAt: null }, data: { revokedAt: now } });
      // A reset link asked for earlier would otherwise replace the password chosen here.
      await tx.passwordResetToken.updateMany({ where: { userId: inv.userId, usedAt: null }, data: { usedAt: now } });
    });
    this.sessions.invalidate(inv.userId);
    return { email: inv.user.email };
  }
}
