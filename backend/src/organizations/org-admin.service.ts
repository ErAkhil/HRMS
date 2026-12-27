import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { hash } from '../common/utils/password-hash';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { refuseOwnerEmail } from '../auth/owner-account';
import { SessionStateService } from '../auth/session-state.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { generateTempPassword } from '../common/utils/temp-password';
import { nextEmployeeCode } from '../employees/employee-code';
import { firstRevision } from '../employees/salary-revisions';
import { reassignmentAudit, type Reassignment } from '../employees/reassign-reports';
import { InvitationsService } from '../invitations/invitations.service';
import { SeatLimitService } from '../plan/seat-limit.service';
import { adminState } from './admin-state.logic';
import { retireWaitingAdmins } from './retire-admins';
import type { AssignAdminDto } from './dto/assign-admin.dto';

/** Someone who can run the company from the inside. */
export const ACTIVE_ADMIN = { isActive: true, role: { in: ['HR_ADMIN', 'SUPER_ADMIN'] } } satisfies Prisma.UserWhereInput;
const HAS_ADMIN = 'This company has an active HR admin who has signed in and manages its people';

export function splitName(full: string) {
  const [firstName, ...rest] = full.trim().split(/\s+/);
  return { firstName, lastName: rest.join(' ') || 'Admin' };
}

@Injectable()
export class OrgAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sessions: SessionStateService,
    private readonly invitations: InvitationsService,
    private readonly seats: SeatLimitService,
  ) {}

  /**
   * The only way a super admin may touch another company's accounts: naming an HR admin when nobody can run it:
   * it has no active admin, or none of them ever signed in (a mistyped address, a lost invitation). The admins who
   * never signed in are then switched off. Once an admin has signed in, that person manages the company's people.
   */
  async assign(orgId: string, dto: AssignAdminDto, user: JwtPayload, ipAddress: string) {
    const email = dto.email.trim().toLowerCase();
    refuseOwnerEmail(email);
    const tempPassword = generateTempPassword();
    const passwordHash = await hash(tempPassword, 12);

    const { promotedId, neverSignedIn, retired, moves } = await this.prisma.$transaction(async (tx) => {
      // Locks the company so two super admins can't both appoint someone.
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM organizations WHERE id = ${orgId} FOR UPDATE`;
      if (!locked.length) throw new NotFoundException('Organization not found');
      const admins = await tx.user.findMany({ where: { ...ACTIVE_ADMIN, orgId }, select: { id: true, role: true, lastLoginAt: true } });
      if (adminState(admins) === 'active') throw new ConflictException(HAS_ADMIN);

      const existing = await tx.user.findUnique({ where: { email }, select: { id: true, orgId: true, lastLoginAt: true, employee: { select: { id: true, isActive: true } } } });
      if (existing && existing.orgId !== orgId) throw new ConflictException('This email is already in use');
      const waiting = admins.map((a) => a.id).filter((id) => id !== existing?.id);
      const replaced = { retired: waiting, moves: await retireWaitingAdmins(tx, orgId, waiting) };
      // Bringing someone back or adding a new admin takes a seat; the admins retired above have freed theirs.
      if (existing ? existing.employee?.isActive === false : true) await this.seats.assertCanAdd(orgId, 1, tx);
      if (existing) {
        await tx.user.update({ where: { id: existing.id }, data: { role: 'HR_ADMIN', isActive: true } });
        // A past last working day would make the nightly job deactivate them again.
        if (existing.employee) {
          await tx.employee.update({ where: { id: existing.employee.id }, data: { isActive: true, exitReason: null, endDate: null } });
        }
        return { promotedId: existing.id, neverSignedIn: !existing.lastLoginAt, ...replaced };
      }

      const created = await tx.user.create({ data: { email, passwordHash, mustChangePassword: true, role: 'HR_ADMIN', orgId } });
      const startDate = new Date();
      await tx.employee.create({
        data: {
          userId: created.id, orgId, email, ...splitName(dto.name),
          employeeCode: await nextEmployeeCode(tx, orgId),
          title: 'HR Administrator', startDate, salary: 0,
          salaryRevisions: firstRevision(orgId, 0, startDate, user.sub),
        },
      });
      return { promotedId: null, neverSignedIn: true, ...replaced };
    });
    this.sessions.invalidate(...retired, ...(promotedId ? [promotedId] : []));
    await this.logMoves(user, moves, ipAddress);
    // Someone promoted who never signed in (imported, or added and never invited) has no password they know: invite them,
    // as a new company's admin is. Someone who has signed in keeps their own password.
    // invited: null when no invitation was needed, false when it could not be emailed.
    const invited = promotedId && neverSignedIn ? (await this.invitations.inviteAdmins(orgId, [promotedId], user)).sent === 1 : null;

    await this.audit.log(user, {
      action: 'org.admin_assigned',
      resource: `Organization ${orgId}`,
      details: retired.length
        ? `Assigned an HR admin and switched off ${retired.length} who never signed in`
        : 'Assigned an HR admin to a company that had none',
      ipAddress,
    });
    return { created: !promotedId, tempPassword: promotedId ? null : tempPassword, invited, replaced: retired.length };
  }

  /** Emails the invitation again while no admin of the company has ever signed in. */
  async resendInvitation(orgId: string, user: JwtPayload, ipAddress: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, select: { id: true } });
    if (!org) throw new NotFoundException('Organization not found');
    const admins = await this.prisma.user.findMany({ where: { ...ACTIVE_ADMIN, orgId }, select: { id: true, role: true, lastLoginAt: true } });
    const state = adminState(admins);
    if (state === 'active') throw new ConflictException(HAS_ADMIN);
    if (state === 'none') throw new ConflictException('This company has no admin to invite. Assign one first.');

    const { sent, failed } = await this.invitations.inviteAdmins(orgId, admins.map((a) => a.id), user);
    if (sent) {
      await this.audit.log(user, {
        action: 'org.admin_invited',
        resource: `Organization ${orgId}`,
        details: `Sent the invitation again to ${sent} HR ${sent === 1 ? 'admin' : 'admins'} who never signed in`,
        ipAddress,
      });
    }
    return { sent, failed };
  }

  private async logMoves(user: JwtPayload, moves: Reassignment[], ipAddress: string) {
    for (const move of moves) await this.audit.log(user, reassignmentAudit(move, ipAddress));
  }
}
