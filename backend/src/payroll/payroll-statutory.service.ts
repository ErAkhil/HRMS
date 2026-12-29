import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { statutoryReport, storedPfWage } from './statutory-report.logic';

@Injectable()
export class PayrollStatutoryService {
  constructor(private readonly prisma: PrismaService) {}

  async forRun(runId: string, orgId: string) {
    const run = await this.prisma.payrollRun.findFirst({ where: { id: runId, orgId }, select: { id: true, month: true, year: true } });
    if (!run) throw new NotFoundException('Payroll run not found');
    const slips = await this.prisma.payslip.findMany({
      where: { payrollRunId: run.id },
      select: {
        grossPay: true, otherDeductions: true, pfDeduction: true, pfEmployer: true, epsEmployer: true,
        esiDeduction: true, esiEmployer: true, professionalTax: true, taxDeduction: true, taxDetail: true,
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeCode: true, uan: true, esiNumber: true, pan: true,
            officeLocation: { select: { name: true, state: true } },
          },
        },
      },
      orderBy: [{ employee: { employeeCode: 'asc' } }, { id: 'asc' }],
    });
    // Professional tax is grouped by the office the person is in now; payslips do not record the office.
    return statutoryReport(run.month, run.year, slips.map((s) => ({
      employeeId: s.employee.id, name: `${s.employee.firstName} ${s.employee.lastName}`, employeeCode: s.employee.employeeCode,
      uan: s.employee.uan, esiNumber: s.employee.esiNumber, pan: s.employee.pan, location: s.employee.officeLocation,
      grossPay: Number(s.grossPay), otherDeductions: Number(s.otherDeductions), pfDeduction: Number(s.pfDeduction),
      pfEmployer: Number(s.pfEmployer), epsEmployer: Number(s.epsEmployer), esiDeduction: Number(s.esiDeduction),
      esiEmployer: Number(s.esiEmployer), professionalTax: Number(s.professionalTax), taxDeduction: Number(s.taxDeduction),
      pfWage: storedPfWage(s.taxDetail),
    })));
  }
}
