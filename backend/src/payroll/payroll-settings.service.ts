import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { isRealCutoff, settingsFrom, type PayrollSettingsRow } from './payroll-settings.logic';
import type { UpdatePayrollSettingsDto } from './dto/payroll-settings.dto';

/** Payroll settings plus the company TAN and PAN, which live on the Organization. */
export type PayrollSettingsView = PayrollSettingsRow & { tan: string | null; pan: string | null };

const TAX_IDS = { tan: true, pan: true } as const;

@Injectable()
export class PayrollSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(orgId: string): Promise<PayrollSettingsView> {
    const [row, org] = await Promise.all([
      this.prisma.payrollSettings.findUnique({ where: { orgId } }),
      this.prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: TAX_IDS }),
    ]);
    return { ...settingsFrom(row), ...org };
  }

  async update(orgId: string, dto: UpdatePayrollSettingsDto): Promise<PayrollSettingsView> {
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
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.payrollSettings.upsert({ where: { orgId }, create: { orgId, ...data }, update: data });
      const org = dto.tan !== undefined || dto.pan !== undefined
        ? await tx.organization.update({ where: { id: orgId }, data: { tan: dto.tan, pan: dto.pan }, select: TAX_IDS })
        : await tx.organization.findUniqueOrThrow({ where: { id: orgId }, select: TAX_IDS });
      return { ...settingsFrom(row), ...org };
    });
  }
}
