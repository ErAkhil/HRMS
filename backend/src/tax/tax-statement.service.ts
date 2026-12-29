import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { toKey } from '../leave/leave-dates';
import { fyRange } from '../payroll/statutory/fy.logic';
import { yearlyTax, type Declared, type TaxBreakdown } from '../payroll/statutory/income-tax.logic';
import { statutoryPay, type EarlierSlip } from '../payroll/statutory-pay.logic';
import { TaxContextService } from './tax-context.service';
import { TaxPeopleService } from './tax-people.service';
import {
  approvedDeclarations,
  employmentPeriod,
  estimateMonth,
  form16Months,
  fyRunFilter,
  quarterTds,
  regimeOf,
  toDeclaration,
  toPriorIncome,
  yearTotals,
} from './tax.logic';

const fullName = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`.trim();
const FULL_MONTH = { working: 1, employed: 1, unpaid: 0 };

/** The employee's tax picture for a financial year: estimate on GET /tax/me, actual figures on Form 16. */
@Injectable()
export class TaxStatementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly context: TaxContextService,
    private readonly people: TaxPeopleService,
  ) {}

  private async employeeOf(orgId: string, employeeId: string) {
    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, orgId },
      select: {
        id: true, firstName: true, lastName: true, employeeCode: true, title: true, pan: true, salary: true, startDate: true, endDate: true,
        officeLocation: { select: { ptMonthly: true, ptFebruary: true } },
      },
    });
    if (!employee) throw new NotFoundException('Employee not found');
    return employee;
  }

  /** This FY's processed payslips, the earlier income HR entered and the approved declarations. */
  private async yearRecords(orgId: string, employeeId: string, fy: number) {
    const [payslips, prior, declarations] = await Promise.all([
      this.prisma.payslip.findMany({
        where: { employeeId, payrollRun: { orgId, status: 'PROCESSED', ...fyRunFilter(fy) } },
        select: {
          grossPay: true, otherDeductions: true, basicSalary: true, hra: true, taxDeduction: true, pfDeduction: true,
          esiDeduction: true, professionalTax: true, taxRegime: true, payrollRun: { select: { year: true, month: true } },
        },
      }),
      this.prisma.priorIncome.findFirst({ where: { orgId, employeeId, fy } }),
      this.prisma.taxDeclaration.findMany({
        where: { orgId, employeeId, fy },
        include: { document: { select: { name: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    ]);
    return { payslips, prior: toPriorIncome(prior), declarations };
  }

  async me(user: JwtPayload, fyQuery?: number) {
    const employeeId = this.context.ownEmployee(user);
    const { today, fy: currentFy } = await this.context.today(user.orgId);
    const fy = fyQuery ?? currentFy;
    const [employee, records, regime, settings] = await Promise.all([
      this.employeeOf(user.orgId, employeeId),
      this.yearRecords(user.orgId, employeeId, fy),
      this.people.regimeState(user.orgId, employeeId, fy, today),
      this.context.statutorySettings(user.orgId),
    ]);
    const declared = approvedDeclarations(records.declarations);
    const months = form16Months(records.payslips);
    const endDate = employee.endDate ? toKey(employee.endDate) : null;
    const at = estimateMonth(fy, today, months.map((m) => m.month), endDate);

    let estimate: { new: TaxBreakdown; old: TaxBreakdown; deductedSoFar: number; monthlyTds: number };
    if (at) {
      const earlier: EarlierSlip[] = records.payslips.map((p) => ({
        year: p.payrollRun.year, month: p.payrollRun.month, grossPay: Number(p.grossPay), otherDeductions: Number(p.otherDeductions),
        basicSalary: Number(p.basicSalary), hra: Number(p.hra), pfDeduction: Number(p.pfDeduction), professionalTax: Number(p.professionalTax),
        taxDeduction: Number(p.taxDeduction), esiDeduction: Number(p.esiDeduction), statutory: p.taxRegime !== null,
      }));
      const location = employee.officeLocation
        ? { ptMonthly: Number(employee.officeLocation.ptMonthly), ptFebruary: employee.officeLocation.ptFebruary === null ? null : Number(employee.officeLocation.ptFebruary) }
        : null;
      const salary = Number(employee.salary);
      // The estimate is the payslip run would produce for the next month to pay, worked out under each regime.
      const run = (r: 'NEW' | 'OLD') =>
        statutoryPay({
          ...at, annualSalary: salary, currentAnnualSalary: salary, days: FULL_MONTH, endDate, settings, location,
          regime: r, declarations: declared, earlier, prior: records.prior,
        }).taxDetail;
      const [n, o] = [run('NEW'), run('OLD')];
      const chosen = regime.regime === 'NEW' ? n : o;
      estimate = { new: n.breakdown, old: o.breakdown, deductedSoFar: chosen.paidBefore.tds, monthlyTds: chosen.tdsDue };
    } else {
      const totals = yearTotals(months, records.prior);
      estimate = { new: actualTax('NEW', totals, declared), old: actualTax('OLD', totals, declared), deductedSoFar: totals.tds, monthlyTds: 0 };
    }

    return {
      fy,
      ...regime,
      declarations: records.declarations.map(toDeclaration),
      priorIncome: records.prior,
      estimate,
    };
  }

  myForm16(user: JwtPayload, fy?: number) {
    return this.form16(user, this.context.ownEmployee(user), fy);
  }

  /** HR may open anyone's statement in their company. */
  employeeForm16(user: JwtPayload, employeeId: string, fy?: number) {
    return this.form16(user, employeeId, fy);
  }

  private async form16(user: JwtPayload, employeeId: string, fyQuery?: number) {
    const fy = fyQuery ?? (await this.context.today(user.orgId)).fy;
    const employee = await this.employeeOf(user.orgId, employeeId);
    const [org, records, choice] = await Promise.all([
      this.prisma.organization.findUniqueOrThrow({ where: { id: user.orgId }, select: { name: true, address: true, tan: true } }),
      this.yearRecords(user.orgId, employeeId, fy),
      this.prisma.taxRegimeChoice.findFirst({ where: { orgId: user.orgId, employeeId, fy }, select: { regime: true } }),
    ]);
    const months = form16Months(records.payslips);
    const totals = yearTotals(months, records.prior);
    const { first, last } = fyRange(fy);
    return {
      fy,
      employer: { name: org.name, address: org.address, tan: org.tan },
      employee: { name: fullName(employee), employeeCode: employee.employeeCode, pan: employee.pan, title: employee.title },
      period: employmentPeriod(first, last, toKey(employee.startDate), employee.endDate ? toKey(employee.endDate) : null),
      breakdown: actualTax(regimeOf(choice), totals, approvedDeclarations(records.declarations)),
      months: months.map(({ year, month, gross, tds, pf, esi, professionalTax }) => ({ year, month, gross, tds, pf, esi, professionalTax })),
      priorIncome: records.prior,
      totalTdsDeducted: totals.tds,
      quarters: quarterTds(months),
    };
  }
}

/** Tax on what was actually paid in the year (payslips plus earlier income). */
function actualTax(regime: 'NEW' | 'OLD', totals: ReturnType<typeof yearTotals>, declarations: Declared[]): TaxBreakdown {
  return yearlyTax({
    regime,
    annualGross: totals.gross,
    annualBasic: totals.basic,
    annualHra: totals.hra,
    annualEmployeePf: totals.pf,
    annualProfessionalTax: totals.professionalTax,
    declarations,
  });
}
