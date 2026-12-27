import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { Plan, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { refuseOwnerEmail } from '../auth/owner-account';
import { nextEmployeeCode } from '../employees/employee-code';
import { firstRevision } from '../employees/salary-revisions';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_WORK_DAYS = [1, 2, 3, 4, 5];
const DAY_MS = 24 * 60 * 60 * 1000;

export interface ProvisionCompanyInput {
  name: string;
  /** Generated from the name when left out. */
  slug?: string;
  plan: Plan;
  /** Records a trial that ends this many days from now. */
  trialDays?: number;
  timezone?: string;
  admin: {
    email: string;
    firstName: string;
    lastName: string;
    passwordHash: string;
    mustChangePassword: boolean;
    title: string;
  };
}

export function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function slugFor(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'company';
  return `${base}-${Date.now().toString(36)}`;
}

/**
 * The one way a company comes into being, for self-serve sign-up and super admin create alike, so both start with
 * the same admin account and defaults.
 */
@Injectable()
export class CompanyProvisioner {
  constructor(private readonly prisma: PrismaService) {}

  /** `claim` runs first in the same transaction; a throw there creates nothing. */
  async provision(input: ProvisionCompanyInput, claim?: (tx: Prisma.TransactionClient) => Promise<void>) {
    const email = input.admin.email.trim().toLowerCase();
    refuseOwnerEmail(email);
    const timezone = input.timezone?.trim() || DEFAULT_TIMEZONE;
    if (!isValidTimeZone(timezone)) throw new BadRequestException('Unknown time zone');

    return this.prisma.$transaction(async (tx) => {
      if (claim) await claim(tx);
      if (await tx.user.findUnique({ where: { email }, select: { id: true } })) {
        throw new ConflictException('An account already exists for this email');
      }

      const org = await tx.organization.create({
        data: { name: input.name.trim(), slug: input.slug ?? slugFor(input.name), plan: input.plan, timezone, workDays: DEFAULT_WORK_DAYS },
      });
      if (input.trialDays) {
        await tx.subscription.create({
          data: { orgId: org.id, plan: input.plan, status: 'trialing', currentPeriodEnd: new Date(Date.now() + input.trialDays * DAY_MS) },
        });
      }
      const user = await tx.user.create({
        data: { email, passwordHash: input.admin.passwordHash, mustChangePassword: input.admin.mustChangePassword, role: 'HR_ADMIN', orgId: org.id },
      });
      const department = await tx.department.create({ data: { name: 'General', orgId: org.id } });
      const startDate = new Date();
      const employee = await tx.employee.create({
        data: {
          userId: user.id,
          orgId: org.id,
          departmentId: department.id,
          employeeCode: await nextEmployeeCode(tx, org.id),
          firstName: input.admin.firstName.trim(),
          lastName: input.admin.lastName.trim(),
          email,
          title: input.admin.title,
          salary: 0,
          startDate,
          salaryRevisions: firstRevision(org.id, 0, startDate),
        },
      });
      await tx.channel.create({
        data: { orgId: org.id, name: 'general', publicName: 'general', isPrivate: false, createdBy: user.id, participants: { create: { userId: user.id } } },
      });
      return { org, user, employee };
    });
  }
}
