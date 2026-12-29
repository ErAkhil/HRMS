import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { isRealCutoff, settingsFrom, type PayrollSettingsRow } from './payroll-settings.logic';
import type { UpdatePayrollSettingsDto } from './dto/payroll-settings.dto';

@Injectable()
export class PayrollSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(orgId: string): Promise<PayrollSettingsRow> {
    return settingsFrom(await this.prisma.payrollSettings.findUnique({ where: { orgId } }));
  }

  async update(orgId: string, dto: UpdatePayrollSettingsDto): Promise<PayrollSettingsRow> {
    if (dto.regimeCutoff !== undefined && !isRealCutoff(dto.regimeCutoff)) {
      throw new BadRequestException('regimeCutoff must be a day that exists every year');
    }
    const data = {
      pfFullBasic: dto.pfFullBasic,
      pfWageCeiling: dto.pfWageCeiling,
      esiEnabled: dto.esiEnabled,
      esiWageCeiling: dto.esiWageCeiling,
      basicPercent: dto.basicPercent,
      hraPercent: dto.hraPercent,
      regimeCutoff: dto.regimeCutoff,
    };
    const row = await this.prisma.payrollSettings.upsert({ where: { orgId }, create: { orgId, ...data }, update: data });
    return settingsFrom(row);
  }
}
