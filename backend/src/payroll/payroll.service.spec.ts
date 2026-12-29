import { BadRequestException, ConflictException } from '@nestjs/common';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { PayrollService } from './payroll.service';

const hr = { sub: 'u', orgId: 'o1', employeeId: 'hr', role: 'HR_ADMIN' } as JwtPayload;

type Staff = {
  id: string; orgId: string; salary: number; startDate: Date; endDate: Date | null; isActive: boolean;
  salaryRevisions?: { annualSalary: number; effectiveFrom: Date }[];
  officeLocation?: { ptMonthly: number; ptFebruary: number | null } | null;
  taxRegimeChoices?: { regime: 'NEW' | 'OLD' }[];
  taxDeclarations?: { section: string; amount: number; approvedAmount: number | null; metroCity: boolean | null }[];
  priorIncomes?: { gross: number; tds: number; pf: number; professionalTax: number }[];
};
type EmployeeWhere = { orgId: string; startDate: { lte: Date }; OR: ({ isActive: true; endDate: null } | { endDate: { gte: Date } })[] };

const d = (key: string) => new Date(`${key}T00:00:00.000Z`);

type Extra = { settings?: object | null; earlier?: object[] };

function setup(staff: Staff[], existingRun: { id: string } | null = null, extra: Extra = {}) {
  const findMany = jest.fn(({ where }: { where: EmployeeWhere }) => Promise.resolve(
    staff
      .filter((e) => e.orgId === where.orgId && e.startDate <= where.startDate.lte)
      .filter((e) => (e.isActive && !e.endDate) || (!!e.endDate && e.endDate >= (where.OR[1] as { endDate: { gte: Date } }).endDate.gte))
      .map((e) => ({
        officeLocation: null, taxRegimeChoices: [], taxDeclarations: [], priorIncomes: [],
        ...e, salaryRevisions: e.salaryRevisions ?? [], leaveRequests: [],
      })),
  ));
  const create = jest.fn((args: { data: object }) => Promise.resolve(args.data));
  const findRun = jest.fn().mockResolvedValue(existingRun);
  const prisma = {
    organization: { findUniqueOrThrow: jest.fn().mockResolvedValue({ timezone: 'UTC', workDays: [1, 2, 3, 4, 5] }) },
    payrollRun: { findUnique: findRun, create },
    employee: { findMany },
    holiday: { findMany: jest.fn().mockResolvedValue([]) },
    payrollSettings: { findUnique: jest.fn().mockResolvedValue(extra.settings ?? null) },
    payslip: { findMany: jest.fn().mockResolvedValue(extra.earlier ?? []) },
  };
  const paidIds = () => (create.mock.calls[0][0].data as { payslips: { create: { employeeId: string }[] } }).payslips.create.map((p) => p.employeeId);
  const slips = () => (create.mock.calls[0][0].data as { payslips: { create: Record<string, unknown>[] } }).payslips.create;
  return { service: new PayrollService(prisma as unknown as PrismaService), findMany, create, findRun, paidIds, slips, prisma };
}

const staff: Staff[] = [
  { id: 'a', orgId: 'o1', salary: 120000, startDate: d('2024-01-01'), endDate: null, isActive: true },
  { id: 'joiner', orgId: 'o1', salary: 120000, startDate: d('2025-07-01'), endDate: null, isActive: true },
  { id: 'gone', orgId: 'o1', salary: 120000, startDate: d('2024-01-01'), endDate: d('2025-05-31'), isActive: false },
  { id: 'other-co', orgId: 'o2', salary: 999999, startDate: d('2024-01-01'), endDate: null, isActive: true },
];

describe('PayrollService.runPayroll', () => {
  it('refuses a month that has not started', async () => {
    const { service, create, findMany } = setup(staff);
    const next = new Date().getUTCFullYear() + 1;
    await expect(service.runPayroll(1, next, hr)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.runPayroll(7, 2090, hr)).rejects.toThrow('Payroll can only be run for a month that has started');
    expect(findMany).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses a month that was already run for this company', async () => {
    const { service, create, findRun } = setup(staff, { id: 'run1' });
    await expect(service.runPayroll(6, 2025, hr)).rejects.toBeInstanceOf(ConflictException);
    expect(findRun).toHaveBeenCalledWith(expect.objectContaining({ where: { orgId_month_year: { orgId: 'o1', month: 6, year: 2025 } } }));
    expect(create).not.toHaveBeenCalled();
  });

  it('pays only people of this company employed in the month', async () => {
    const { service, findMany, paidIds, create } = setup(staff);
    await service.runPayroll(6, 2025, hr);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { orgId: 'o1', startDate: { lte: d('2025-06-30') }, OR: [{ isActive: true, endDate: null }, { endDate: { gte: d('2025-06-01') } }] },
    }));
    expect(paidIds()).toEqual(['a']);
    expect(create.mock.calls[0][0].data).toMatchObject({ orgId: 'o1', month: 6, year: 2025, totalGross: 10000 });
  });

  it('includes a joiner from the month they start, and a leaver up to the month they leave', async () => {
    const july = setup(staff);
    await july.service.runPayroll(7, 2025, hr);
    expect(july.paidIds()).toEqual(['a', 'joiner']);
    const may = setup(staff);
    await may.service.runPayroll(5, 2025, hr);
    expect(may.paidIds()).toEqual(['a', 'gone']);
  });

  it('pays a past month at the salary of that month, and splits a month around a raise', async () => {
    const kavya: Staff = {
      id: 'k', orgId: 'o1', salary: 900_000, startDate: d('2024-01-01'), endDate: null, isActive: true,
      salaryRevisions: [{ annualSalary: 600_000, effectiveFrom: d('2024-01-01') }, { annualSalary: 900_000, effectiveFrom: d('2025-12-15') }],
    };
    const slip = async (month: number) => {
      const { service, create } = setup([kavya]);
      await service.runPayroll(month, 2025, hr);
      return (create.mock.calls[0][0].data as { payslips: { create: { grossPay: number }[] } }).payslips.create[0].grossPay;
    };
    expect(await slip(3)).toBe(50_000);
    // 14 days at 50,000 a month and 17 at 75,000, of 31.
    expect(await slip(12)).toBe(63_709.68);
  });

  it('falls back to the current salary for someone with no salary history', async () => {
    const { service, create } = setup([staff[0]]);
    await service.runPayroll(3, 2025, hr);
    expect(create.mock.calls[0][0].data).toMatchObject({ totalGross: 10_000 });
  });

  it('refuses a month in which nobody was employed', async () => {
    const { service, create } = setup(staff.filter((e) => e.orgId === 'o2'));
    await expect(service.runPayroll(6, 2025, hr)).rejects.toThrow('Nobody was employed in this month');
    expect(create).not.toHaveBeenCalled();
  });
});

describe('PayrollService.getInsights', () => {
  function insights(payslipCount: number, headcount: number, runs = [{ id: 'r1', month: 5, year: 2025, totalGross: 300000, totalNet: 250000, totalDeductions: 50000 }]) {
    const payslips = Array.from({ length: payslipCount }, () => ({ grossPay: 300000 / payslipCount, employee: { department: { name: 'Eng' } } }));
    const prisma = {
      payrollRun: { findMany: jest.fn().mockResolvedValue(runs) },
      employee: { count: jest.fn().mockResolvedValue(headcount) },
      payslip: { findMany: jest.fn().mockResolvedValue(payslips) },
    };
    return new PayrollService(prisma as unknown as PrismaService).getInsights(hr);
  }

  it('averages the latest run over the people it paid, not today\'s headcount', async () => {
    const result = await insights(3, 10);
    expect(result.avgSalary).toBe(100000);
    expect(result.headcount).toBe(10);
  });

  it('gives 0 when the run has no payslips or there is no run', async () => {
    expect((await insights(0, 10)).avgSalary).toBe(0);
    expect((await insights(0, 10, [])).avgSalary).toBe(0);
  });
});

describe('PayrollService pay periods', () => {
  it('lists payslips by the month they pay, not by when they were made', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    await new PayrollService({ payslip: { findMany } } as unknown as PrismaService).getMyPayslips(hr);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: [{ payrollRun: { year: 'desc' } }, { payrollRun: { month: 'desc' } }] }));
  });

  it('gives net pay and deductions for each month of the trend', async () => {
    const run = { id: 'r1', month: 5, year: 2025, totalGross: '300', totalNet: '250', totalDeductions: '50' };
    const prisma = {
      payrollRun: { findMany: jest.fn().mockResolvedValue([run]) },
      employee: { count: jest.fn().mockResolvedValue(1) },
      payslip: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const { trend } = await new PayrollService(prisma as unknown as PrismaService).getInsights(hr);
    expect(trend).toEqual([{ label: 'May', total: 300, net: 250, deductions: 50 }]);
  });
});

describe('PayrollService.runPayroll statutory', () => {
  const person = (over: Partial<Staff> = {}): Staff => ({ id: 'p', orgId: 'o1', salary: 1_800_000, startDate: d('2024-01-01'), endDate: null, isActive: true, ...over });
  const settingsRow = { orgId: 'o1', pfFullBasic: false, pfWageCeiling: 15_000, esiEnabled: true, esiWageCeiling: 21_000, basicPercent: null, hraPercent: 40, regimeCutoff: '04-30', updatedAt: new Date() };

  it('stores PF split, TDS, regime and tax detail, with defaults when the company saved no settings', async () => {
    const { service, slips, create } = setup([person()]);
    await service.runPayroll(4, 2026, hr);
    expect(slips()[0]).toMatchObject({ grossPay: 150_000, pfDeduction: 1800, pfEmployer: 550, epsEmployer: 1250, esiDeduction: 0, taxDeduction: 12_567, taxRegime: 'NEW', netPay: 135_633 });
    expect(slips()[0].taxDetail).toMatchObject({ fy: 2026, monthsLeft: 12, pfWage: 15_000 });
    expect(create.mock.calls[0][0].data).toMatchObject({ totalGross: 150_000, totalDeductions: 14_367, totalNet: 135_633 });
  });

  it('counts ESI and professional tax in the deductions of the run', async () => {
    const { service, slips, create } = setup([person({ salary: 240_000, officeLocation: { ptMonthly: 200, ptFebruary: null } })]);
    await service.runPayroll(8, 2026, hr);
    expect(slips()[0]).toMatchObject({ pfDeduction: 1600, esiDeduction: 150, esiEmployer: 650, professionalTax: 200, netPay: 18_050 });
    expect(create.mock.calls[0][0].data).toMatchObject({ totalDeductions: 1950 });
  });

  it("uses the company's PF setting", async () => {
    const { service, slips } = setup([person()], null, { settings: { ...settingsRow, pfFullBasic: true } });
    await service.runPayroll(4, 2026, hr);
    // 12% of the full 1,00,000 basic.
    expect(slips()[0]).toMatchObject({ pfDeduction: 12_000, epsEmployer: 1250, pfEmployer: 10_750 });
  });

  it('taxes under the chosen old regime with the approved amounts of approved declarations', async () => {
    const { service, slips, findMany } = setup([person({
      salary: 1_200_000, taxRegimeChoices: [{ regime: 'OLD' }],
      taxDeclarations: [{ section: 'RENT_HRA', amount: 300_000, approvedAmount: 240_000, metroCity: false }, { section: 'SEC_80C', amount: 50_000, approvedAmount: null, metroCity: null }],
    })]);
    await service.runPayroll(4, 2026, hr);
    // Same worked example as statutory-pay.logic.spec: 1,00,027 a year, 8,336 a month.
    expect(slips()[0]).toMatchObject({ taxRegime: 'OLD', taxDeduction: 8_336 });
    expect(findMany.mock.calls[0][0]).toMatchObject({ select: {
      taxRegimeChoices: { where: { fy: 2026 } }, taxDeclarations: { where: { fy: 2026, status: 'APPROVED' } }, priorIncomes: { where: { fy: 2026 } },
    } });
  });

  it("counts this company's earlier payslips of the year and the tax they deducted", async () => {
    const earlier = [4, 5, 6, 7, 8, 9, 10, 11].map((month) => ({
      employeeId: 'p', grossPay: 150_000, otherDeductions: 0, basicSalary: 100_000, hra: 40_000, pfDeduction: 1800, professionalTax: 0,
      taxDeduction: 12_567, esiDeduction: 0, taxRegime: 'NEW', payrollRun: { year: 2026, month },
    }));
    const { service, slips, prisma } = setup([person()], null, { earlier });
    await service.runPayroll(12, 2026, hr);
    expect(prisma.payslip.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { employeeId: { in: ['p'] }, payrollRun: { orgId: 'o1', OR: [{ year: 2026, month: { gte: 4 } }, { year: 2027, month: { lte: 3 } }] } },
    }));
    expect(slips()[0]).toMatchObject({ taxDeduction: 12_566 });
  });
});

describe('PayrollService payslip JSON', () => {
  it('gives numbers, the new lines and employer cost', async () => {
    const stored = {
      id: 's1', employeeId: 'hr', basicSalary: '100000', hra: '40000', allowances: '10000', grossPay: '150000', taxDeduction: '12567',
      pfDeduction: '1800', otherDeductions: '0', esiDeduction: '0', professionalTax: '200', pfEmployer: '550', epsEmployer: '1250',
      esiEmployer: '0', netPay: '135433', taxRegime: 'NEW', taxDetail: { fy: 2026 },
      payrollRun: { id: 'r1', totalGross: '150000', totalNet: '135433', totalDeductions: '14567' }, employee: { firstName: 'A' },
    };
    const findFirst = jest.fn().mockResolvedValue(stored);
    const slip = await new PayrollService({ payslip: { findFirst } } as unknown as PrismaService).getPayslip('s1', hr);
    expect(slip).toMatchObject({ grossPay: 150_000, professionalTax: 200, taxRegime: 'NEW', taxDetail: { fy: 2026 }, employerCost: 151_800, payrollRun: { totalGross: 150_000 } });
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 's1', employee: { orgId: 'o1' } } }));
  });

  it('shows a payslip from before statutory payroll as stored', async () => {
    const old = { basicSalary: 6666.66, hra: 2666.67, allowances: 666.67, grossPay: 10_000, taxDeduction: 1000, pfDeduction: 800, otherDeductions: 0,
      esiDeduction: 0, professionalTax: 0, pfEmployer: 0, epsEmployer: 0, esiEmployer: 0, netPay: 8200, taxRegime: null, taxDetail: null,
      payrollRun: { month: 5, year: 2025, status: 'PROCESSED' } };
    const [slip] = await new PayrollService({ payslip: { findMany: jest.fn().mockResolvedValue([old]) } } as unknown as PrismaService).getMyPayslips(hr);
    expect(slip).toMatchObject({ taxDeduction: 1000, pfDeduction: 800, netPay: 8200, taxRegime: null, taxDetail: null, employerCost: 10_000 });
  });
});
