import {
  Injectable,
  ConflictException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { hash } from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateOrgDto } from './dto/create-org.dto';
import type { UpdatePlanDto } from './dto/update-plan.dto';
import type { UpgradeRequestDto } from './dto/upgrade-request.dto';
import { PlanService } from '../plan/plan.service';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly plans: PlanService,
    private readonly mail: MailService,
  ) {}

  async getAll() {
    const orgs = await this.prisma.organization.findMany({
      include: {
        _count: { select: { users: true, employees: true } },
        subscription: { select: { status: true, currentPeriodEnd: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return orgs.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      plan: o.plan,
      logoUrl: o.logoUrl,
      address: o.address,
      createdAt: o.createdAt.toISOString(),
      userCount: o._count.users,
      employeeCount: o._count.employees,
      subscriptionStatus: o.subscription?.status ?? null,
      subscriptionEnds: o.subscription?.currentPeriodEnd.toISOString() ?? null,
    }));
  }

  async create(dto: CreateOrgDto, user: JwtPayload, ipAddress: string) {
    const adminEmail = dto.adminEmail.trim().toLowerCase();
    const [slugExists, emailExists] = await Promise.all([
      this.prisma.organization.findUnique({ where: { slug: dto.slug } }),
      this.prisma.user.findUnique({ where: { email: adminEmail } }),
    ]);
    if (slugExists) throw new ConflictException('Slug already taken');
    if (emailExists) throw new ConflictException('Email already in use');

    const passwordHash = await hash(dto.adminPassword, 12);
    const nameParts = dto.adminName.trim().split(/\s+/);
    const firstName = nameParts[0];
    const lastName = nameParts.slice(1).join(' ') || 'Admin';

    const newOrg = await this.prisma.organization.create({
      data: { name: dto.name, slug: dto.slug, plan: dto.plan },
    });

    let newUserId: string;
    try {
      const newUser = await this.prisma.user.create({
        data: {
          email: adminEmail,
          passwordHash,
          role: 'HR_ADMIN',
          orgId: newOrg.id,
        },
      });
      newUserId = newUser.id;
    } catch {
      await this.prisma.organization.delete({ where: { id: newOrg.id } }).catch(() => null);
      throw new ConflictException('Failed to create admin user — email may already be in use');
    }

    try {
      const empCount = await this.prisma.employee.count({ where: { orgId: newOrg.id } });
      await this.prisma.employee.create({
        data: {
          userId: newUserId,
          orgId: newOrg.id,
          employeeCode: `EMP-${String(empCount + 1).padStart(4, '0')}`,
          firstName,
          lastName,
          email: adminEmail,
          title: 'HR Administrator',
          startDate: new Date(),
          salary: 0,
        },
      });
    } catch {
      // Non-fatal: admin can still log in; employee profile can be created later
    }

    await this.audit.log(user, {
      action: 'org.created',
      resource: `Organization ${newOrg.id}`,
      details: `Created org "${dto.name}" with plan ${dto.plan}`,
      ipAddress,
    });

    return { id: newOrg.id, name: newOrg.name };
  }

  async updatePlan(dto: UpdatePlanDto, user: JwtPayload, ipAddress: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: dto.orgId } });
    if (!org) throw new NotFoundException('Organization not found');

    await this.prisma.organization.update({
      where: { id: dto.orgId },
      data: { plan: dto.plan },
    });
    this.plans.invalidate(dto.orgId);

    await this.audit.log(user, {
      action: 'org.plan_changed',
      resource: `Organization ${dto.orgId}`,
      details: `Plan changed from ${org.plan} to ${dto.plan}`,
      ipAddress,
    });
  }

  async delete(orgId: string, user: JwtPayload) {
    if (orgId === user.orgId) {
      throw new ForbiddenException('Cannot delete your own organization');
    }

    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException('Organization not found');

    await this.prisma.organization.delete({ where: { id: orgId } });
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
        where: { role: 'SUPER_ADMIN', isActive: true },
        select: { email: true },
      }),
    ]);
    if (!org) throw new NotFoundException('Organization not found');

    const recipients = [...admins.map((a) => a.email), org.hrEmail ?? ''].filter(Boolean);
    await this.mail.send({
      orgId: user.orgId,
      to: recipients.length ? recipients : 'sales@monja.app',
      event: 'org.upgrade_requested',
      content: {
        subject: `Plan upgrade request: ${org.name} → ${dto.plan}`,
        paragraphs: [
          `${user.email} requested a plan change for ${org.name} from ${org.plan} to ${dto.plan}.`,
          ...(dto.note?.trim() ? [`Note: ${dto.note.trim()}`] : []),
        ],
      },
    });

    await this.audit.log(user, {
      action: 'org.upgrade_requested',
      resource: `Organization ${user.orgId}`,
      details: `Requested plan upgrade from ${org.plan} to ${dto.plan}`,
      ipAddress,
    });

    return { applied: false, requested: true, plan: dto.plan };
  }
}
