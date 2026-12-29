import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { todayIn } from '../leave/leave-dates';
import { fyOf } from '../payroll/statutory/fy.logic';
import { DEFAULT_SETTINGS, type StatutorySettings } from '../payroll/statutory/contributions.logic';

const DEFAULT_CUTOFF = '04-30';

/** Shared lookups for the tax module: today and the FY in the company's time zone, and id checks. */
@Injectable()
export class TaxContextService {
  constructor(private readonly prisma: PrismaService) {}

  async today(orgId: string) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { timezone: true } });
    const today = todayIn(org.timezone);
    return { today, fy: fyOf(today) };
  }

  /** The company's PF/ESI/structure settings, or the defaults when it has never saved any. */
  async statutorySettings(orgId: string): Promise<StatutorySettings> {
    const row = await this.prisma.payrollSettings.findUnique({ where: { orgId } });
    if (!row) return DEFAULT_SETTINGS;
    const { pfFullBasic, pfWageCeiling, esiEnabled, esiWageCeiling, basicPercent, hraPercent } = row;
    return { pfFullBasic, pfWageCeiling, esiEnabled, esiWageCeiling, basicPercent, hraPercent };
  }

  async regimeCutoff(orgId: string): Promise<string> {
    const settings = await this.prisma.payrollSettings.findUnique({ where: { orgId }, select: { regimeCutoff: true } });
    return settings?.regimeCutoff ?? DEFAULT_CUTOFF;
  }

  /** The caller's own employee id; accounts without a profile have no tax record. */
  ownEmployee(user: JwtPayload): string {
    if (!user.employeeId) throw new BadRequestException('Your account has no employee profile, so it has no tax record');
    return user.employeeId;
  }

  /** An employee of the caller's company, or 404 (another company's people look like nobody). */
  async orgEmployee(user: JwtPayload, employeeId: string) {
    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, orgId: user.orgId },
      select: { id: true, firstName: true, lastName: true },
    });
    if (!employee) throw new NotFoundException('Employee not found');
    return employee;
  }
}
