import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { toKey } from '../leave/leave-dates';
import { statutoryReport, storedPfWage } from './statutory-report.logic';
import { slipDays, type FilingRow } from './filings/filing-common.logic';

@Injectable()
export class PayrollStatutoryService {
  constructor(private readonly prisma: PrismaService) {}

  async forRun(runId: string, orgId: string) {
    const { report } = await this.load(runId, orgId);
    return report;
  }

  /** The run's report with each row's office, leaving day and days, for the monthly filing files. */
  async filingRows(runId: string, orgId: string): Promise<{ month: number; year: number; rows: FilingRow[] }> {
    const { report, slips } = await this.load(runId, orgId);
    const rows = report.rows.map((r, i) => {
      const s = slips[i];
      return {
        ...r,
        location: s.employee.officeLocation,
        endDate: s.employee.endDate ? toKey(s.employee.endDate) : null,
        days: slipDays(s.taxDetail, report.year, report.month, Number(s.grossPay), Number(s.otherDeductions)),
      };
    });
    return { month: report.month, year: report.year, rows };
  }

  private async load(runId: string, orgId: string) {
    const run = await this.prisma.payrollRun.findFirst({ where: { id: runId, orgId }, select: { id: true, month: true, year: true } });
    if (!run) throw new NotFoundException('Payroll run not found');
    const slips = await this.prisma.payslip.findMany({
      where: { payrollRunId: run.id },
      select: {
        grossPay: true, otherDeductions: true, pfDeduction: true, pfEmployer: true, epsEmployer: true,
        esiDeduction: true, esiEmployer: true, professionalTax: true, taxDeduction: true, taxDetail: true,
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeCode: true, uan: true, esiNumber: true, pan: true, endDate: true,
            officeLocation: { select: { name: true, state: true } },
          },
        },
      },
      orderBy: [{ employee: { employeeCode: 'asc' } }, { id: 'asc' }],
    });
    // Professional tax is grouped by the office the person is in now; payslips do not record the office.
    const report = statutoryReport(run.month, run.year, slips.map((s) => ({
      employeeId: s.employee.id, name: `${s.employee.firstName} ${s.employee.lastName}`.trim(), employeeCode: s.employee.employeeCode,
      uan: s.employee.uan, esiNumber: s.employee.esiNumber, pan: s.employee.pan, location: s.employee.officeLocation,
      grossPay: Number(s.grossPay), otherDeductions: Number(s.otherDeductions), pfDeduction: Number(s.pfDeduction),
      pfEmployer: Number(s.pfEmployer), epsEmployer: Number(s.epsEmployer), esiDeduction: Number(s.esiDeduction),
      esiEmployer: Number(s.esiEmployer), professionalTax: Number(s.professionalTax), taxDeduction: Number(s.taxDeduction),
      pfWage: storedPfWage(s.taxDetail),
    })));
    return { report, slips };
  }
}
