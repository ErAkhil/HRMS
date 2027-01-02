import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { toKey } from '../../leave/leave-dates';
import { fyRunFilter } from '../../tax/tax.logic';
import type { FilingFile } from './filing-common.logic';
import { toChallan } from './tds-challan.logic';
import { challansFile, deducteesFile, quarterMonths, quarterSummary, type TdsLine } from './tds-return.logic';
import { salaryFile, type SalaryPerson } from './tds-salary.logic';

export type ReturnPart = 'challans' | 'deductees' | 'salary';

const fullName = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`.trim();

/** Quarterly TDS return on salaries (Form 24Q): what is ready and the files for Protean's utility. */
@Injectable()
export class TdsReturnService {
  constructor(private readonly prisma: PrismaService) {}

  private async quarter(orgId: string, fy: number, quarter: number) {
    const months = quarterMonths(fy, quarter);
    const inQuarter = { OR: months.map(({ year, month }) => ({ year, month })) };
    const [org, runs, challans] = await Promise.all([
      this.prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { name: true, tan: true, pan: true, address: true } }),
      this.prisma.payrollRun.findMany({ where: { orgId, status: 'PROCESSED', ...inQuarter }, select: { id: true, year: true, month: true } }),
      this.prisma.tdsChallan.findMany({ where: { orgId, ...inQuarter } }),
    ]);
    const slips = runs.length
      ? await this.prisma.payslip.findMany({
        where: { payrollRunId: { in: runs.map((r) => r.id) } },
        select: {
          payrollRunId: true, grossPay: true, otherDeductions: true, taxDeduction: true,
          employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, pan: true } },
        },
        orderBy: [{ employee: { employeeCode: 'asc' } }, { id: 'asc' }],
      })
      : [];
    const lines: TdsLine[] = slips.map((s) => {
      const run = runs.find((r) => r.id === s.payrollRunId);
      return {
        year: run?.year ?? 0, month: run?.month ?? 0, employeeId: s.employee.id, employeeCode: s.employee.employeeCode,
        name: fullName(s.employee), pan: s.employee.pan, paid: Number(s.grossPay) - Number(s.otherDeductions), tds: Number(s.taxDeduction),
      };
    });
    const summary = quarterSummary(fy, quarter, org, runs, challans.map(toChallan), lines);
    return { summary, lines };
  }

  async summary(orgId: string, fy: number, quarter: number) {
    return (await this.quarter(orgId, fy, quarter)).summary;
  }

  async file(orgId: string, fy: number, quarter: number, part: ReturnPart): Promise<FilingFile> {
    if (part === 'salary' && quarter !== 4) throw new BadRequestException('Salary details (Annexure II) are filed with the fourth quarter only');
    const { summary, lines } = await this.quarter(orgId, fy, quarter);
    if (part === 'challans') return challansFile(summary, lines);
    if (part === 'deductees') return deducteesFile(summary, lines);
    return salaryFile(fy, await this.salaryPeople(orgId, fy), summary.warnings);
  }

  /** Everyone paid in the financial year, with what Form 16 needs. */
  private async salaryPeople(orgId: string, fy: number): Promise<SalaryPerson[]> {
    const employees = await this.prisma.employee.findMany({
      where: { orgId, payslips: { some: { payrollRun: { orgId, status: 'PROCESSED', ...fyRunFilter(fy) } } } },
      select: {
        employeeCode: true, firstName: true, lastName: true, pan: true, startDate: true, endDate: true,
        payslips: {
          where: { payrollRun: { orgId, status: 'PROCESSED', ...fyRunFilter(fy) } },
          select: {
            grossPay: true, otherDeductions: true, basicSalary: true, hra: true, taxDeduction: true, pfDeduction: true,
            esiDeduction: true, professionalTax: true, payrollRun: { select: { year: true, month: true } },
          },
        },
        priorIncomes: { where: { orgId, fy } },
        taxDeclarations: { where: { orgId, fy }, select: { section: true, status: true, approvedAmount: true, metroCity: true } },
        taxRegimeChoices: { where: { orgId, fy }, select: { regime: true } },
      },
      orderBy: [{ employeeCode: 'asc' }, { id: 'asc' }],
    });
    return employees.map((e) => ({
      employeeCode: e.employeeCode, name: fullName(e), pan: e.pan, startDate: toKey(e.startDate), endDate: e.endDate ? toKey(e.endDate) : null,
      payslips: e.payslips, prior: e.priorIncomes[0] ?? null, declarations: e.taxDeclarations, regime: e.taxRegimeChoices[0] ?? null,
    }));
  }
}
