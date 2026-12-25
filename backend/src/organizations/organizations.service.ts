import {
  Injectable,
  ConflictException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import type { Plan, Prisma } from '@prisma/client';
import { hash } from '../common/utils/password-hash';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { OWNER_ACCOUNT, OWNER_PROTECTED, refuseOwnerEmail } from '../auth/owner-account';
import { splitRecipients, upgradeRecipients } from './upgrade-recipients';
import { SessionStateService } from '../auth/session-state.service';
import { EventsGateway } from '../events/events.gateway';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateOrgDto } from './dto/create-org.dto';
import type { UpdatePlanDto } from './dto/update-plan.dto';
import type { UpgradeRequestDto } from './dto/upgrade-request.dto';
import { deleteCompany } from './company-data';
import type { ListOrgsDto } from './dto/list-orgs.dto';
import { adminState } from './admin-state.logic';
import { ACTIVE_ADMIN, splitName } from './org-admin.service';
import { PlanService } from '../plan/plan.service';
import { generateTempPassword } from '../common/utils/temp-password';
import { InvitationsService } from '../invitations/invitations.service';
import { CompanyProvisioner } from './company-provisioner.service';
import { TRIAL_STATUS } from '../plan/plan-trial.logic';

const PAGE_SIZE = 25;
const NEEDS_ADMIN = { users: { none: ACTIVE_ADMIN } } satisfies Prisma.OrganizationWhereInput;
const COMPANY = {
  id: true, name: true, slug: true, plan: true, createdAt: true,
  _count: { select: { users: true, employees: true } },
  // Whoever signed in last comes first, so one row is enough to know whether anybody ever did.
  users: { where: ACTIVE_ADMIN, select: { role: true, lastLoginAt: true }, orderBy: { lastLoginAt: { sort: 'desc', nulls: 'last' } }, take: 1 },
} satisfies Prisma.OrganizationSelect;

function serializeCompany({ _count, users, createdAt, ...org }: Prisma.OrganizationGetPayload<{ select: typeof COMPANY }>) {
  const admin = adminState(users);
  return {
    ...org, createdAt: createdAt.toISOString(), userCount: _count.users, employeeCount: _count.employees,
    needsAdmin: admin === 'none', adminWaiting: admin === 'waiting',
  };
}

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly plans: PlanService,
    private readonly mail: MailService,
    private readonly events: EventsGateway,
    private readonly sessions: SessionStateService,
    private readonly provisioner: CompanyProvisioner,
    private readonly invitations: InvitationsService,
  ) {}

  /** Company details only. A super admin never gets another company's people from here. */
  async list({ page = 1, search, plan, needsAdmin }: ListOrgsDto) {
    const text = search?.trim();
    const where: Prisma.OrganizationWhereInput = {
      ...(plan && { plan }),
      ...(needsAdmin && NEEDS_ADMIN),
      ...(text && { OR: [{ name: { contains: text, mode: 'insensitive' } }, { slug: { contains: text, mode: 'insensitive' } }] }),
    };
    const [orgs, total, plans, needsAdminCount] = await Promise.all([
      this.prisma.organization.findMany({
        where,
        select: COMPANY,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.organization.count({ where }),
      this.prisma.organization.groupBy({ by: ['plan'], _count: { _all: true } }),
      this.prisma.organization.count({ where: NEEDS_ADMIN }),
    ]);
    const planCounts: Record<Plan, number> = { BASIC: 0, PRO: 0, PRO_PLUS: 0, PRO_MAX: 0 };
    for (const row of plans) planCounts[row.plan] = row._count._all;
    return { items: orgs.map(serializeCompany), total, page, pageSize: PAGE_SIZE, planCounts, needsAdminCount };
  }

  async getOne(id: string) {
    const org = await this.prisma.organization.findUnique({ where: { id }, select: COMPANY });
    if (!org) throw new NotFoundException('Organization not found');
    return serializeCompany(org);
  }

  async create(dto: CreateOrgDto, user: JwtPayload, ipAddress: string) {
    const adminEmail = dto.adminEmail.trim().toLowerCase();
    refuseOwnerEmail(adminEmail);
    const [slugExists, emailExists] = await Promise.all([
      this.prisma.organization.findUnique({ where: { slug: dto.slug } }),
      this.prisma.user.findUnique({ where: { email: adminEmail } }),
    ]);
    if (slugExists) throw new ConflictException('Slug already taken');
    if (emailExists) throw new ConflictException('Email already in use');

    const { org: newOrg, user: admin } = await this.provisioner.provision({
      name: dto.name,
      slug: dto.slug,
      plan: dto.plan,
      // Nobody ever sees this password: the admin chooses their own from the emailed invitation.
      admin: { email: adminEmail, ...splitName(dto.adminName), passwordHash: await hash(generateTempPassword(24), 12), mustChangePassword: true, title: 'HR Administrator' },
    });
    const invited = (await this.invitations.inviteAdmins(newOrg.id, [admin.id], user)).sent === 1;

    await this.audit.log(user, {
      action: 'org.created',
      resource: `Organization ${newOrg.id}`,
      details: `Created org "${dto.name}" with plan ${dto.plan}${invited ? ' and invited its admin' : '; the invitation to its admin could not be emailed'}`,
      ipAddress,
    });

    return { id: newOrg.id, name: newOrg.name, adminEmail, invited };
  }

  async updatePlan(dto: UpdatePlanDto, user: JwtPayload, ipAddress: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: dto.orgId } });
    if (!org) throw new NotFoundException('Organization not found');

    // A plan chosen by a super admin ends any running trial, or the trial job would downgrade it when the trial ends.
    // currentPeriodEnd can't be null, so it stays as a record of when the trial would have ended; nothing acts on it
    // for an active subscription.
    const [, trial] = await this.prisma.$transaction([
      this.prisma.organization.update({ where: { id: dto.orgId }, data: { plan: dto.plan } }),
      this.prisma.subscription.updateMany({ where: { orgId: dto.orgId, status: TRIAL_STATUS }, data: { status: 'active', plan: dto.plan } }),
    ]);
    this.plans.invalidate(dto.orgId);
    this.events.emitToOrg(dto.orgId, 'session:changed', {});

    await this.audit.log(user, {
      action: 'org.plan_changed',
      resource: `Organization ${dto.orgId}`,
      details: `Plan changed from ${org.plan} to ${dto.plan}${trial.count ? '; trial ended and the plan kept' : ''}`,
      ipAddress,
    });
  }

  async delete(orgId: string, user: JwtPayload, ipAddress: string) {
    if (orgId === user.orgId) {
      throw new ForbiddenException('Cannot delete your own organization');
    }
    if (await this.prisma.user.count({ where: { ...OWNER_ACCOUNT, orgId } })) throw new ForbiddenException(OWNER_PROTECTED);

    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException('Organization not found');

    const people = await this.prisma.user.findMany({ where: { orgId }, select: { id: true } });
    await this.prisma.$transaction((tx) => deleteCompany(tx, orgId), { timeout: 120_000 });
    this.sessions.invalidate(...people.map((p) => p.id));
    this.plans.invalidate(orgId);
    await this.audit.log(user, { action: 'org.deleted', resource: `Organization ${orgId}`, details: `Deleted org "${org.name}"`, ipAddress });
  }

  async requestUpgrade(dto: UpgradeRequestDto, user: JwtPayload, ipAddress: string) {
    if (user.role === 'SUPER_ADMIN') {
      await this.updatePlan({ orgId: user.orgId, plan: dto.plan }, user, ipAddress);
      return { applied: true, requested: false, plan: dto.plan };
    }

    const [org, admins] = await Promise.all([
      this.prisma.organization.findUnique({
        where: { id: user.orgId },
        select: { name: true, plan: true, hrEmail: true },
      }),
      this.prisma.user.findMany({
        where: upgradeRecipients(user.orgId),
        select: { email: true, orgId: true, role: true },
      }),
    ]);
    if (!org) throw new NotFoundException('Organization not found');

    const request = {
      event: 'org.upgrade_requested',
      content: {
        subject: `Plan upgrade request: ${org.name} → ${dto.plan}`,
        paragraphs: [
          `${user.email} requested a plan change for ${org.name} from ${org.plan} to ${dto.plan}.`,
          ...(dto.note?.trim() ? [`Note: ${dto.note.trim()}`] : []),
        ],
      },
    };
    // The platform owner gets it outside the company's log, so its HR doesn't see the owner's address. Super admins of
    // other companies never get it: it names this company and carries the requester's note.
    const { own, owners } = splitRecipients(admins, user.orgId);
    for (const to of owners.length ? owners : ['sales@monja.app']) await this.mail.send({ ...request, orgId: null, to });
    for (const to of own) await this.mail.send({ ...request, orgId: user.orgId, to });
    if (org.hrEmail) await this.mail.send({ ...request, orgId: user.orgId, to: org.hrEmail });

    await this.audit.log(user, {
      action: 'org.upgrade_requested',
      resource: `Organization ${user.orgId}`,
      details: `Requested plan upgrade from ${org.plan} to ${dto.plan}`,
      ipAddress,
    });

    return { applied: false, requested: true, plan: dto.plan };
  }
}
