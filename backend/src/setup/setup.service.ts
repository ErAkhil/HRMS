import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { todayIn, toDate, yearOf } from '../leave/leave-dates';
import { ADMIN_ROLES, isSetupDismissed, setupProgress, withSetupDismissed, type SetupProgress } from './setup.logic';

@Injectable()
export class SetupService {
  constructor(private readonly prisma: PrismaService) {}

  async getProgress(user: JwtPayload): Promise<SetupProgress> {
    const orgId = user.orgId;
    const [org, me] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: orgId }, select: { hrEmail: true, timezone: true } }),
      this.prisma.user.findUnique({ where: { id: user.sub }, select: { preferences: true } }),
    ]);
    if (!org || !me) throw new NotFoundException('Company not found');

    const year = yearOf(todayIn(org.timezone));
    const staff = { orgId, isActive: true, user: { role: { notIn: ADMIN_ROLES } } };
    const [departments, employees, unmanaged, leavePolicies, holidaysThisYear, othersSignedIn] = await Promise.all([
      this.prisma.department.count({ where: { orgId } }),
      this.prisma.employee.count({ where: staff }),
      this.prisma.employee.count({ where: { ...staff, managerId: null } }),
      this.prisma.leavePolicy.count({ where: { orgId } }),
      this.prisma.holiday.count({ where: { orgId, date: { gte: toDate(`${year}-01-01`), lte: toDate(`${year}-12-31`) } } }),
      this.prisma.user.count({ where: { orgId, isActive: true, id: { not: user.sub }, lastLoginAt: { not: null } } }),
    ]);

    return setupProgress(
      { hrEmailSet: Boolean(org.hrEmail), departments, employees, unmanaged, leavePolicies, holidaysThisYear, othersSignedIn },
      isSetupDismissed(me.preferences),
    );
  }

  async setDismissed(user: JwtPayload, dismissed: boolean): Promise<{ dismissed: boolean }> {
    // Locked so a settings save in another tab can't drop this flag, or this write drop its changes.
    await this.prisma.$transaction(async (tx) => {
      const [me] = await tx.$queryRaw<{ preferences: unknown }[]>`SELECT preferences FROM users WHERE id = ${user.sub} AND "orgId" = ${user.orgId} FOR UPDATE`;
      if (!me) throw new NotFoundException('User not found');
      await tx.user.update({
        where: { id: user.sub },
        data: { preferences: withSetupDismissed(me.preferences, dismissed) as Prisma.InputJsonValue },
      });
    });
    return { dismissed };
  }
}
