import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { UpdateOrgSettingsDto } from './dto/update-org-settings.dto';

const SETTINGS_SELECT = { timezone: true, workDays: true, hrEmail: true } as const;

function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

@Injectable()
export class OrgSettingsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async get(orgId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, select: SETTINGS_SELECT });
    if (!org) throw new NotFoundException('Organization not found');
    return org;
  }

  async update(dto: UpdateOrgSettingsDto, user: JwtPayload, ipAddress: string) {
    if (dto.timezone !== undefined && !isValidTimeZone(dto.timezone)) {
      throw new BadRequestException('Unknown time zone');
    }
    const before = await this.get(user.orgId);

    const updated = await this.prisma.organization.update({
      where: { id: user.orgId },
      data: {
        ...(dto.timezone !== undefined && { timezone: dto.timezone }),
        ...(dto.workDays !== undefined && { workDays: [...dto.workDays].sort((a, b) => a - b) }),
        ...(dto.hrEmail !== undefined && { hrEmail: dto.hrEmail?.trim().toLowerCase() ?? null }),
      },
      select: SETTINGS_SELECT,
    });

    const changed = (Object.keys(SETTINGS_SELECT) as (keyof typeof SETTINGS_SELECT)[])
      .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(updated[key]));
    if (changed.length) {
      await this.audit.log(user, {
        action: 'org.settings_updated',
        resource: 'Organization settings',
        details: `Changed ${changed.join(', ')}`,
        ipAddress,
      });
    }
    return updated;
  }
}
