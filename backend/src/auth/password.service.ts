import { BadRequestException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { compare, hash } from '../common/utils/password-hash';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { validatePasswordStrength } from '../common/utils/password-validator';
import { AuthService } from './auth.service';
import { SessionStateService } from './session-state.service';
import { closeOpenLinks } from './open-links';

const RESET_TTL_MS = 60 * 60 * 1000;
const MAX_RESETS_PER_HOUR = 3;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

function assertStrong(password: string) {
  const strength = validatePasswordStrength(password);
  if (!strength.isValid) throw new BadRequestException(strength.errors.join('. '));
}

@Injectable()
export class PasswordService {
  private readonly logger = new Logger(PasswordService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly sessions: SessionStateService,
    private readonly mail: MailService,
  ) {}

  /** Changes the password, signs out every other device and returns fresh tokens for this one. */
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.isActive) throw new UnauthorizedException('Invalid credentials');

    if (!(await compare(currentPassword, user.passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException('New password must be different from the current one');
    }
    assertStrong(newPassword);

    await this.setPassword(userId, newPassword);
    await this.notifyChanged(user.orgId, user.email);
    return this.auth.issueTokens(userId);
  }

  /** Revokes every session including the caller's; returns fresh tokens so this device stays in. */
  async signOutOtherDevices(userId: string) {
    await this.prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
    this.sessions.invalidate(userId);
    return this.auth.issueTokens(userId);
  }

  /** Always resolves the same way so the endpoint can't be used to discover which emails exist. */
  async requestReset(email: string, ip: string | null) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: { id: true, email: true, orgId: true, isActive: true },
    });
    if (!user?.isActive) return;

    const recent = await this.prisma.passwordResetToken.count({
      where: { userId: user.id, createdAt: { gt: new Date(Date.now() - RESET_TTL_MS) } },
    });
    if (recent >= MAX_RESETS_PER_HOUR) {
      this.logger.warn(`Password reset rate limit reached for user ${user.id}`);
      return;
    }

    const token = randomBytes(32).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS), requestedIp: ip },
      }),
    ]);

    await this.mail.send({
      orgId: user.orgId,
      to: user.email,
      event: 'auth.password_reset_requested',
      content: {
        subject: 'Reset your password',
        paragraphs: [
          'We received a request to reset the password for your account.',
          'The link below works once and expires in 1 hour.',
        ],
        action: { label: 'Reset password', url: `${this.mail.appUrl}/reset-password?token=${token}` },
        footnote: "If you didn't ask for this, you can ignore this email — your password stays the same.",
      },
    });
  }

  async resetWithToken(token: string, newPassword: string) {
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { select: { id: true, email: true, orgId: true, isActive: true } } },
    });
    if (!record || record.usedAt || record.expiresAt < new Date() || !record.user.isActive) {
      throw new BadRequestException('This reset link is invalid or has expired. Request a new one.');
    }
    assertStrong(newPassword);

    // Claim the token atomically so two concurrent submissions can't both succeed.
    const claimed = await this.prisma.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count === 0) throw new BadRequestException('This reset link has already been used.');

    await this.setPassword(record.user.id, newPassword);
    await this.notifyChanged(record.user.orgId, record.user.email);
  }

  /** A new password also closes every reset link and invitation still open, so none can overwrite it. */
  private async setPassword(userId: string, password: string) {
    const now = new Date();
    const passwordHash = await hash(password, 12);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash, passwordChangedAt: now, mustChangePassword: false, tokenVersion: { increment: 1 } },
      }),
      ...closeOpenLinks(this.prisma, userId, now),
    ]);
    this.sessions.invalidate(userId);
  }

  private notifyChanged(orgId: string, email: string) {
    return this.mail.send({
      orgId,
      to: email,
      event: 'auth.password_changed',
      content: {
        subject: 'Your password was changed',
        paragraphs: [
          'The password for your account was just changed and all other sessions were signed out.',
          "If this wasn't you, contact your HR administrator immediately.",
        ],
        action: { label: 'Sign in', url: `${this.mail.appUrl}/login` },
      },
    });
  }
}
