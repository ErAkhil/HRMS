import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { MailContent } from '../mail/mail-layout';

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_BATCH = 500;

export type InvitationStatus = 'none' | 'pending' | 'expired' | 'accepted';
export type SkipReason = 'owner' | 'inactive' | 'signed_in';

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** An invitation that can still be used. */
export function openInvitation(now: Date): Prisma.InvitationWhereInput {
  return { acceptedAt: null, revokedAt: null, expiresAt: { gt: now } };
}

/** A revoked invitation counts as none: the person can simply be invited again. */
export function invitationStatus(inv: { acceptedAt: Date | null; revokedAt: Date | null; expiresAt: Date } | null, now: Date): InvitationStatus {
  if (!inv) return 'none';
  if (inv.acceptedAt) return 'accepted';
  if (inv.revokedAt) return 'none';
  return inv.expiresAt > now ? 'pending' : 'expired';
}

/**
 * Why someone can't be invited, or null if they can. Only people who never signed in qualify: for anyone else the
 * link would let whoever holds it replace a password the person already chose.
 */
export function skipReason(
  person: { isActive: boolean; lastLoginAt: Date | null; isOwner: boolean },
): SkipReason | null {
  if (person.isOwner) return 'owner';
  if (!person.isActive) return 'inactive';
  if (person.lastLoginAt) return 'signed_in';
  return null;
}

export function invitationMail(input: { firstName: string; inviterName: string; companyName: string; url: string; expiresAt: Date; timeZone: string }): MailContent {
  const expires = input.expiresAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: input.timeZone });
  return {
    subject: `${input.inviterName} invited you to join ${input.companyName} on Monja`,
    paragraphs: [
      `Hi ${input.firstName},`,
      `${input.inviterName} has invited you to join ${input.companyName} on Monja HRMS, where your team handles leave, attendance, payroll and performance in one place.`,
      'Choose your password to get started. It takes less than a minute.',
    ],
    action: { label: 'Accept invitation', url: input.url },
    footnote: `This link works once and expires on ${expires}. If you weren’t expecting this email, you can ignore it.`,
  };
}
