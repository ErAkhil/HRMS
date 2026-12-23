import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { isOwnerAccount } from '../auth/owner-account';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import {
  INVITE_TTL_MS, MAX_BATCH, hashToken, invitationMail, invitationStatus, newToken, openInvitation, skipReason, type SkipReason,
} from './invitation.logic';

const PERSON = {
  id: true, email: true, role: true, isActive: true, lastLoginAt: true,
  employee: { select: { firstName: true } },
} satisfies Prisma.UserSelect;
type Person = Prisma.UserGetPayload<{ select: typeof PERSON }>;
type Inviter = Pick<JwtPayload, 'sub' | 'email' | 'orgId'>;

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  /** Every id must be in the caller's company, or nothing is sent. */
  async send(userIds: string[], user: JwtPayload, ipAddress: string) {
    const ids = [...new Set(userIds)];
    const people = await this.prisma.user.findMany({ where: { id: { in: ids }, orgId: user.orgId }, select: PERSON });
    if (people.length !== ids.length) throw new NotFoundException('User not found');
    const result = await this.deliver(user.orgId, people, user);
    await this.logSent(user, result.sent, ipAddress);
    return result;
  }

  /** Everyone active who never signed in and holds no usable invitation, up to one batch at a time. */
  async sendToEveryone(user: JwtPayload, ipAddress: string) {
    const where = this.notInvitedWhere(user.orgId, new Date());
    const people = await this.prisma.user.findMany({ where, select: PERSON, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: MAX_BATCH });
    const result = await this.deliver(user.orgId, people, user);
    await this.logSent(user, result.sent, ipAddress);
    return { ...result, remaining: await this.prisma.user.count({ where: this.notInvitedWhere(user.orgId, new Date()) }) };
  }

  /** For the admins of a company nobody has signed in to yet; it has nobody else to send them. */
  async inviteAdmins(orgId: string, userIds: string[], inviter: Inviter) {
    const people = await this.prisma.user.findMany({ where: { id: { in: userIds }, orgId }, select: PERSON });
    if (!people.length) throw new NotFoundException('User not found');
    return this.deliver(orgId, people, inviter);
  }

  /** The latest invitation of each listed person in the caller's company, and how many could still be invited. */
  async status(orgId: string, userIds: string[]) {
    const now = new Date();
    const [latest, notInvited] = await Promise.all([
      this.prisma.invitation.findMany({
        where: { orgId, userId: { in: [...new Set(userIds)] } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        distinct: ['userId'],
        select: { id: true, userId: true, acceptedAt: true, revokedAt: true, expiresAt: true, lastSentAt: true, sentCount: true },
      }),
      this.prisma.user.count({ where: this.notInvitedWhere(orgId, now) }),
    ]);
    const items = latest.map((inv) => ({
      userId: inv.userId,
      invitationId: inv.id,
      status: invitationStatus(inv, now),
      lastSentAt: inv.lastSentAt.toISOString(),
      expiresAt: inv.expiresAt.toISOString(),
      sentCount: inv.sentCount,
    }));
    return { items, notInvited };
  }

  async revoke(id: string, user: JwtPayload, ipAddress: string) {
    const inv = await this.prisma.invitation.findFirst({ where: { id, orgId: user.orgId }, select: { id: true, acceptedAt: true, revokedAt: true } });
    if (!inv) throw new NotFoundException('Invitation not found');
    if (inv.acceptedAt) throw new ConflictException('This invitation was already accepted');
    if (!inv.revokedAt) {
      await this.prisma.invitation.updateMany({ where: { id, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log(user, { action: 'invitation.revoked', resource: `Invitation ${id}`, ipAddress });
    }
  }

  private notInvitedWhere(orgId: string, now: Date): Prisma.UserWhereInput {
    return { orgId, isActive: true, lastLoginAt: null, invitations: { none: openInvitation(now) } };
  }

  private async deliver(orgId: string, people: Person[], inviter: Inviter) {
    const skipped: { id: string; reason: SkipReason }[] = [];
    const eligible: Person[] = [];
    for (const person of people) {
      const reason = skipReason({ ...person, isOwner: isOwnerAccount(person) });
      if (reason) skipped.push({ id: person.id, reason });
      else eligible.push(person);
    }
    if (!eligible.length) return { sent: 0, failed: 0, skipped };

    const now = new Date();
    const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
    const ids = eligible.map((p) => p.id);
    const tokens = new Map(ids.map((id) => [id, newToken()]));
    const [org, sender, previous] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: orgId }, select: { name: true, timezone: true } }),
      this.prisma.employee.findUnique({ where: { userId: inviter.sub }, select: { firstName: true, lastName: true } }),
      this.prisma.invitation.groupBy({ by: ['userId'], where: { userId: { in: ids } }, _count: { _all: true } }),
    ]);
    if (!org) throw new NotFoundException('Organization not found');
    const sentBefore = new Map(previous.map((row) => [row.userId, row._count._all]));

    // Sending again replaces the old link, so only the newest email works.
    await this.prisma.$transaction([
      this.prisma.invitation.updateMany({ where: { userId: { in: ids }, acceptedAt: null, revokedAt: null }, data: { revokedAt: now } }),
      this.prisma.invitation.createMany({
        data: eligible.map((p) => ({
          orgId, userId: p.id, tokenHash: hashToken(tokens.get(p.id)!), expiresAt, invitedById: inviter.sub,
          sentCount: (sentBefore.get(p.id) ?? 0) + 1, lastSentAt: now,
        })),
      }),
    ]);

    const inviterName = sender ? `${sender.firstName} ${sender.lastName}`.trim() : inviter.email;
    const failedIds: string[] = [];
    for (const person of eligible) {
      const logged = await this.mail.send({
        orgId,
        to: person.email,
        event: 'invitation',
        content: invitationMail({
          firstName: person.employee?.firstName ?? person.email.split('@')[0],
          inviterName,
          companyName: org.name,
          url: `${this.mail.appUrl}/invite/${tokens.get(person.id)}`,
          expiresAt,
          timeZone: org.timezone,
        }),
      });
      if (logged?.status === 'FAILED') failedIds.push(person.id);
    }
    // Nobody got these links. Left open, the person would show as invited and "Invite everyone" would pass them by.
    if (failedIds.length) {
      await this.prisma.invitation.updateMany({
        where: { tokenHash: { in: failedIds.map((id) => hashToken(tokens.get(id)!)) }, acceptedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { sent: eligible.length - failedIds.length, failed: failedIds.length, skipped };
  }

  private async logSent(user: JwtPayload, sent: number, ipAddress: string) {
    if (!sent) return;
    await this.audit.log(user, {
      action: 'invitation.sent',
      resource: `Organization ${user.orgId}`,
      details: `Sent ${sent} ${sent === 1 ? 'invitation' : 'invitations'}`,
      ipAddress,
    });
  }
}
