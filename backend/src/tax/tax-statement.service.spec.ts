import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { yearlyTax } from '../payroll/statutory/income-tax.logic';
import { TaxContextService } from './tax-context.service';
import { TaxPeopleService } from './tax-people.service';
import { TaxStatementService } from './tax-statement.service';

const as = (role: JwtPayload['role'], employeeId: string | null = 'me', orgId = 'o1') => ({ sub: 'u1', orgId, employeeId, role }) as JwtPayload;
const slip = (year: number, month: number, tds: number) => ({
  grossPay: 100000, otherDeductions: 0, basicSalary: 66666.67, hra: 26666.67, taxDeduction: tds, pfDeduction: 1800,
  esiDeduction: 0, professionalTax: 0, taxRegime: 'NEW', payrollRun: { year, month },
});
const employee = {
  id: 'me', firstName: 'Ann', lastName: 'Lee', employeeCode: 'E1', title: 'Engineer', pan: 'ABCDE1234F', salary: 1200000,
  startDate: new Date('2024-01-01T00:00:00Z'), endDate: null, officeLocation: null,
};

function setup(opts: { employee?: object | null; payslips?: object[]; declarations?: object[]; prior?: object | null; regime?: string } = {}) {
  const db = {
    organization: { findUniqueOrThrow: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata', name: 'Acme', address: 'Sector 17', tan: 'CHDA12345B' }) },
    payrollSettings: { findUnique: jest.fn().mockResolvedValue(null) },
    employee: { findFirst: jest.fn().mockResolvedValue(opts.employee === undefined ? employee : opts.employee) },
    payslip: { findMany: jest.fn().mockResolvedValue(opts.payslips ?? [slip(2026, 4, 3000), slip(2026, 11, 3000), slip(2027, 1, 2000)]) },
    priorIncome: { findFirst: jest.fn().mockResolvedValue(opts.prior ?? null) },
    taxDeclaration: { findMany: jest.fn().mockResolvedValue(opts.declarations ?? []) },
    taxRegimeChoice: { findFirst: jest.fn().mockResolvedValue(opts.regime ? { regime: opts.regime, changes: 1 } : null) },
  };
  const prisma = db as unknown as PrismaService;
  const context = new TaxContextService(prisma);
  jest.spyOn(context, 'today').mockResolvedValue({ today: '2026-12-29', fy: 2026 });
  const people = new TaxPeopleService(prisma, context, { log: jest.fn() } as unknown as AuditService);
  return { service: new TaxStatementService(prisma, context, people), db };
}

const approved80C = {
  id: 'd1', fy: 2026, section: 'SEC_80C', amount: 150000, approvedAmount: 150000, status: 'APPROVED', description: null, metroCity: null,
  landlordPan: null, documentId: 'doc1', document: { name: 'PPF' }, reviewNote: null, reviewedAt: new Date(), createdAt: new Date(),
};

describe('TaxStatementService', () => {
  describe('my tax', () => {
    it('needs an employee profile', async () => {
      const { service } = setup();
      await expect(service.me(as('SUPER_ADMIN', null))).rejects.toThrow(BadRequestException);
    });

    it('estimates both regimes from the payslips so far and counts tax already deducted', async () => {
      const { service, db } = setup({ declarations: [approved80C], prior: { gross: 0, tds: 1000, pf: 0, professionalTax: 0, note: null } });
      const out = await service.me(as('EMPLOYEE'));
      expect(db.payslip.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ employeeId: 'me', payrollRun: expect.objectContaining({ orgId: 'o1', status: 'PROCESSED' }) as object }) as object }));
      expect(out).toMatchObject({ fy: 2026, regime: 'NEW', regimeChanges: 0, canChangeRegime: false, cutoff: '2026-04-30', priorIncome: { tds: 1000 } });
      expect(out.declarations).toHaveLength(1);
      expect(out.estimate.new.regime).toBe('NEW');
      expect(out.estimate.old.regime).toBe('OLD');
      expect(out.estimate.old.deductions.find((d) => d.section === 'SEC_80C')?.allowed).toBe(150000);
      expect(out.estimate.deductedSoFar).toBe(9000);
      expect(out.estimate.monthlyTds).toBeGreaterThanOrEqual(0);
    });

    it('uses the actual year for a past FY, with nothing more to deduct', async () => {
      const { service } = setup();
      const out = await service.me(as('EMPLOYEE'), 2025);
      expect(out.estimate).toMatchObject({ deductedSoFar: 8000, monthlyTds: 0 });
      expect(out.estimate.new.grossSalary).toBe(300000);
    });

    it("404s when the profile isn't in the caller's company", async () => {
      const { service } = setup({ employee: null });
      await expect(service.me(as('EMPLOYEE'))).rejects.toThrow(NotFoundException);
    });
  });

  describe('Form 16', () => {
    it("builds the year from that FY's payslips plus earlier income", async () => {
      const { service } = setup({ regime: 'OLD', prior: { gross: 200000, tds: 5000, pf: 3600, professionalTax: 0, note: 'Old job' } });
      const out = await service.myForm16(as('EMPLOYEE'), 2026);
      expect(out.employer).toEqual({ name: 'Acme', address: 'Sector 17', tan: 'CHDA12345B' });
      expect(out.employee).toEqual({ name: 'Ann Lee', employeeCode: 'E1', pan: 'ABCDE1234F', title: 'Engineer' });
      expect(out.period).toEqual({ from: '2026-04-01', to: '2027-03-31' });
      expect(out.months.map((m) => `${m.year}-${m.month}`)).toEqual(['2026-4', '2026-11', '2027-1']);
      expect(out.months[0]).toEqual({ year: 2026, month: 4, gross: 100000, tds: 3000, pf: 1800, esi: 0, professionalTax: 0 });
      expect(out.totalTdsDeducted).toBe(13000);
      expect(out.quarters).toEqual([{ q: 1, tds: 3000 }, { q: 2, tds: 0 }, { q: 3, tds: 3000 }, { q: 4, tds: 2000 }]);
      expect(out.breakdown).toEqual(
        yearlyTax({ regime: 'OLD', annualGross: 500000, annualBasic: 200000.01, annualHra: 80000.01, annualEmployeePf: 9000, annualProfessionalTax: 0, declarations: [] }),
      );
    });

    it("404s HR asking for another company's employee", async () => {
      const { service, db } = setup({ employee: null });
      await expect(service.employeeForm16(as('HR_ADMIN', 'hr', 'o2'), 'e9', 2026)).rejects.toThrow(NotFoundException);
      expect(db.employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'e9', orgId: 'o2' } }));
      expect(db.payslip.findMany).not.toHaveBeenCalled();
    });
  });
});
