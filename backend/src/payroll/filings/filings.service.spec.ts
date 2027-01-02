import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import type { AuditService } from '../../audit/audit.service';
import type { JwtPayload } from '../../auth/types/jwt-payload.type';
import { PayrollStatutoryService } from '../payroll-statutory.service';
import { RunFilingsService } from './run-filings.service';
import { TdsChallanService } from './tds-challan.service';
import { TdsReturnService } from './tds-return.service';

const user = { sub: 'u1', orgId: 'o1', email: 'hr@acme.in', role: 'HR_ADMIN' } as JwtPayload;
const run = { id: 'r1', month: 8, year: 2026 };
const whereOf = (fn: jest.Mock) => (fn.mock.calls as unknown as [{ where: object }][])[0][0].where;

describe('RunFilingsService', () => {
  function setup(found: object | null) {
    const findMany = jest.fn().mockResolvedValue([{
      grossPay: '20000', otherDeductions: '0', pfDeduction: '1600', pfEmployer: '489', epsEmployer: '1111', esiDeduction: '150', esiEmployer: '650',
      professionalTax: '200', taxDeduction: '0', taxDetail: { pfWage: 13_333.34, days: { calendar: 31, employed: 31, paid: 30, ncp: 1 } },
      employee: {
        id: 'e1', firstName: 'Ravi', lastName: 'K', employeeCode: 'E1', uan: '100000000001', esiNumber: '2200000001', pan: 'ABCDE1234F',
        endDate: new Date('2026-08-20T00:00:00.000Z'), officeLocation: { name: 'HQ', state: 'Karnataka' },
      },
    }]);
    const prisma = { payrollRun: { findFirst: jest.fn().mockResolvedValue(found) }, payslip: { findMany } } as unknown as PrismaService;
    return { service: new RunFilingsService(new PayrollStatutoryService(prisma)), prisma, findMany };
  }

  it("refuses another company's run", async () => {
    const { service, findMany } = setup(null);
    await expect(service.file('ecr', 'run-of-o2', 'o1')).rejects.toBeInstanceOf(NotFoundException);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('builds the ECR, ESI and PT files from the run payslips', async () => {
    const { service } = setup(run);
    expect((await service.file('ecr', 'r1', 'o1')).content).toBe('100000000001#~#Ravi K#~#20000#~#13333#~#13333#~#13333#~#1600#~#1111#~#489#~#1#~#0');
    expect((await service.file('esi', 'r1', 'o1')).content).toContain('"2200000001","Ravi K","30","20000","2","20/08/2026"');
    expect((await service.file('pt', 'r1', 'o1')).content).toContain('"Karnataka","HQ","E1","Ravi K","20000","200"');
  });
});

describe('TdsChallanService', () => {
  function setup(found: object | null = run) {
    const saved = { ...run, id: 'c1', bsrCode: '0510002', depositDate: new Date('2026-09-07T00:00:00.000Z'), challanSerial: '00123', tax: '500', interest: '0', fee: '0' };
    const db = {
      payrollRun: { findFirst: jest.fn().mockResolvedValue(found) },
      organization: { findUniqueOrThrow: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) },
      tdsChallan: {
        findUnique: jest.fn().mockResolvedValue(saved),
        upsert: jest.fn().mockResolvedValue(saved),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const audit = { log: jest.fn() };
    return { service: new TdsChallanService(db as unknown as PrismaService, audit as unknown as AuditService), db, audit };
  }
  const dto = { bsrCode: '0510002', depositDate: '2026-09-07', challanSerial: '00123', tax: 500 };

  it("refuses another company's run for every action", async () => {
    const { service, db } = setup(null);
    await expect(service.get('r2', 'o1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.save('r2', user, dto, 'ip')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove('r2', user, 'ip')).rejects.toBeInstanceOf(NotFoundException);
    expect(db.payrollRun.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'r2', orgId: 'o1' } }));
    expect(db.tdsChallan.upsert).not.toHaveBeenCalled();
    expect(db.tdsChallan.deleteMany).not.toHaveBeenCalled();
  });

  it("reads the run month's challan as numbers", async () => {
    const { service, db } = setup();
    expect(await service.get('r1', 'o1')).toMatchObject({ depositDate: '2026-09-07', tax: 500, interest: 0 });
    expect(db.tdsChallan.findUnique).toHaveBeenCalledWith({ where: { orgId_year_month: { orgId: 'o1', year: 2026, month: 8 } } });
  });

  it('saves on the company and month, and logs it', async () => {
    const { service, db, audit } = setup();
    await service.save('r1', user, dto, '1.2.3.4');
    const args = (db.tdsChallan.upsert.mock.calls as unknown as [{ where: object; create: Record<string, unknown> }][])[0][0];
    expect(args.where).toEqual({ orgId_year_month: { orgId: 'o1', year: 2026, month: 8 } });
    expect(args.create).toMatchObject({ orgId: 'o1', year: 2026, month: 8, tax: 500, interest: 0, fee: 0, enteredById: 'u1' });
    expect(audit.log).toHaveBeenCalledWith(user, expect.objectContaining({ action: 'payroll.tds-challan.saved', ipAddress: '1.2.3.4' }));
  });

  it('refuses a deposit date that is not real, before the month or in the future', async () => {
    const { service, db } = setup();
    await expect(service.save('r1', user, { ...dto, depositDate: '2026-02-30' }, 'ip')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.save('r1', user, { ...dto, depositDate: '2026-07-31' }, 'ip')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.save('r1', user, { ...dto, depositDate: '2999-01-01' }, 'ip')).rejects.toBeInstanceOf(BadRequestException);
    expect(db.tdsChallan.upsert).not.toHaveBeenCalled();
  });

  it("removes only the company's challan for the month, logging only a real removal", async () => {
    const { service, db, audit } = setup();
    await service.remove('r1', user, 'ip');
    expect(db.tdsChallan.deleteMany).toHaveBeenCalledWith({ where: { orgId: 'o1', year: 2026, month: 8 } });
    expect(audit.log).toHaveBeenCalledTimes(1);
    db.tdsChallan.deleteMany.mockResolvedValue({ count: 0 });
    await service.remove('r1', user, 'ip');
    expect(audit.log).toHaveBeenCalledTimes(1);
  });
});

describe('TdsReturnService', () => {
  function setup() {
    const db = {
      organization: { findUniqueOrThrow: jest.fn().mockResolvedValue({ name: 'Acme', tan: 'BLRA12345B', pan: 'AAACA1234A', address: null }) },
      payrollRun: { findMany: jest.fn().mockResolvedValue([{ id: 'r10', year: 2026, month: 10 }]) },
      tdsChallan: { findMany: jest.fn().mockResolvedValue([]) },
      payslip: {
        findMany: jest.fn().mockResolvedValue([{
          payrollRunId: 'r10', grossPay: '150000', otherDeductions: '0', taxDeduction: '12567',
          employee: { id: 'e1', employeeCode: 'E1', firstName: 'Ravi', lastName: 'K', pan: 'ABCDE1234F' },
        }]),
      },
      employee: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return { service: new TdsReturnService(db as unknown as PrismaService), db };
  }

  it("reads only the caller's company and explains a missing challan", async () => {
    const { service, db } = setup();
    const s = await service.summary('o1', 2026, 3);
    expect(db.organization.findUniqueOrThrow).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'o1' } }));
    expect(whereOf(db.payrollRun.findMany)).toMatchObject({ orgId: 'o1', status: 'PROCESSED' });
    expect(whereOf(db.tdsChallan.findMany)).toMatchObject({ orgId: 'o1' });
    expect(s).toMatchObject({ fy: 2026, quarter: 3, ready: false, totals: { tds: 12_567, deposited: 0 } });
    expect(s.months.map((m) => m.runId)).toEqual(['r10', null, null]);
    expect(s.warnings[0].issue).toMatch(/No TDS challan entered for October 2026/);
  });

  it('gives salary details only for the fourth quarter, for the company only', async () => {
    const { service, db } = setup();
    await expect(service.file('o1', 2026, 3, 'salary')).rejects.toBeInstanceOf(BadRequestException);
    const file = await service.file('o1', 2026, 4, 'salary');
    expect(file.fileName).toBe('24Q-FY2026-27-Q4-salary.csv');
    expect(whereOf(db.employee.findMany)).toMatchObject({ orgId: 'o1' });
    expect((await service.file('o1', 2026, 3, 'deductees')).rows).toBe(1);
  });
});
