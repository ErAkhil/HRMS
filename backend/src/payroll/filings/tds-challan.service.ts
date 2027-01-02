import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { isDayKey, toDate, todayIn } from '../../leave/leave-dates';
import type { JwtPayload } from '../../auth/types/jwt-payload.type';
import type { TdsChallanDto } from '../dto/filings.dto';
import { monthName } from './filing-common.logic';
import { depositDateProblem, toChallan, type TdsChallan } from './tds-challan.logic';

/** The income tax challan that paid a run's TDS, one per salary month. */
@Injectable()
export class TdsChallanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async runOf(runId: string, orgId: string) {
    const run = await this.prisma.payrollRun.findFirst({ where: { id: runId, orgId }, select: { id: true, month: true, year: true } });
    if (!run) throw new NotFoundException('Payroll run not found');
    return run;
  }

  async get(runId: string, orgId: string): Promise<TdsChallan | null> {
    const run = await this.runOf(runId, orgId);
    const row = await this.prisma.tdsChallan.findUnique({ where: { orgId_year_month: { orgId, year: run.year, month: run.month } } });
    return row ? toChallan(row) : null;
  }

  async save(runId: string, user: JwtPayload, dto: TdsChallanDto, ip: string): Promise<TdsChallan> {
    const { orgId } = user;
    const run = await this.runOf(runId, orgId);
    if (!isDayKey(dto.depositDate)) throw new BadRequestException('depositDate must be a real day written YYYY-MM-DD');
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { timezone: true } });
    const problem = depositDateProblem(dto.depositDate, run.year, run.month, todayIn(org.timezone));
    if (problem) throw new BadRequestException(problem);

    const data = {
      bsrCode: dto.bsrCode, depositDate: toDate(dto.depositDate), challanSerial: dto.challanSerial,
      tax: dto.tax, interest: dto.interest ?? 0, fee: dto.fee ?? 0, enteredById: user.sub,
    };
    const row = await this.prisma.tdsChallan.upsert({
      where: { orgId_year_month: { orgId, year: run.year, month: run.month } },
      create: { orgId, year: run.year, month: run.month, ...data },
      update: data,
    });
    await this.audit.log(user, {
      action: 'payroll.tds-challan.saved',
      resource: `TdsChallan ${row.id}`,
      details: `TDS challan for ${monthName(run.month, run.year)}: BSR ${dto.bsrCode}, serial ${dto.challanSerial}, deposited ${dto.depositDate}, tax ${dto.tax}`,
      ipAddress: ip,
    });
    return toChallan(row);
  }

  async remove(runId: string, user: JwtPayload, ip: string): Promise<void> {
    const run = await this.runOf(runId, user.orgId);
    const { count } = await this.prisma.tdsChallan.deleteMany({ where: { orgId: user.orgId, year: run.year, month: run.month } });
    if (!count) return;
    await this.audit.log(user, {
      action: 'payroll.tds-challan.removed',
      resource: `PayrollRun ${run.id}`,
      details: `Removed the TDS challan for ${monthName(run.month, run.year)}`,
      ipAddress: ip,
    });
  }
}
