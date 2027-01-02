import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { PayrollSettingsService } from './payroll-settings.service';
import { PayrollStatutoryService } from './payroll-statutory.service';

describe('PayrollSettingsService', () => {
  function setup(row: object | null = null) {
    const upsert = jest.fn(({ create }: { create: object }) => Promise.resolve({ pfFullBasic: false, pfWageCeiling: 15_000, esiEnabled: true, esiWageCeiling: 21_000, basicPercent: null, hraPercent: 40, regimeCutoff: '04-30', ...create }));
    const organization = {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ tan: 'BLRA12345B', pan: null }),
      update: jest.fn(({ data }: { data: object }) => Promise.resolve({ tan: 'BLRA12345B', pan: null, ...data })),
    };
    const prisma: Record<string, unknown> = { payrollSettings: { findUnique: jest.fn().mockResolvedValue(row), upsert }, organization };
    prisma.$transaction = (fn: (tx: unknown) => unknown) => fn(prisma);
    return { service: new PayrollSettingsService(prisma as unknown as PrismaService), upsert, organization };
  }

  it('gives the defaults to a company that saved none', async () => {
    expect(await setup().service.get('o1')).toMatchObject({ pfWageCeiling: 15_000, basicPercent: null, regimeCutoff: '04-30', tan: 'BLRA12345B', pan: null });
  });

  it("saves TAN and PAN on the caller's company only when given", async () => {
    const { service, organization } = setup();
    expect(await service.update('o1', { hraPercent: 50 })).toMatchObject({ tan: 'BLRA12345B', pan: null });
    expect(organization.update).not.toHaveBeenCalled();
    expect(await service.update('o1', { pan: 'AAACA1234A', tan: null })).toMatchObject({ tan: null, pan: 'AAACA1234A' });
    expect(organization.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'o1' }, data: { tan: null, pan: 'AAACA1234A' } }));
  });

  it("saves to the caller's company only and returns the settings without ids", async () => {
    const { service, upsert } = setup();
    const saved = await service.update('o1', { pfFullBasic: true, basicPercent: 50 });
    const args = upsert.mock.calls[0][0] as unknown as { where: object; create: object };
    expect(args.where).toEqual({ orgId: 'o1' });
    expect(args.create).toMatchObject({ orgId: 'o1', pfFullBasic: true, basicPercent: 50 });
    expect(saved).toMatchObject({ pfFullBasic: true, basicPercent: 50 });
    expect(saved).not.toHaveProperty('orgId');
  });

  it('refuses a cut-off day that does not exist every year', async () => {
    const { service, upsert } = setup();
    await expect(service.update('o1', { regimeCutoff: '02-29' })).rejects.toBeInstanceOf(BadRequestException);
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('PayrollStatutoryService', () => {
  it("refuses a run of another company and reads only the caller's", async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const findMany = jest.fn();
    const service = new PayrollStatutoryService({ payrollRun: { findFirst }, payslip: { findMany } } as unknown as PrismaService);
    await expect(service.forRun('run-of-o2', 'o1')).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'run-of-o2', orgId: 'o1' } }));
    expect(findMany).not.toHaveBeenCalled();
  });

  it('builds the figures from the run payslips', async () => {
    const findFirst = jest.fn().mockResolvedValue({ id: 'r1', month: 8, year: 2026 });
    const findMany = jest.fn().mockResolvedValue([{
      grossPay: '20000', otherDeductions: '0', pfDeduction: '1600', pfEmployer: '489', epsEmployer: '1111', esiDeduction: '150', esiEmployer: '650',
      professionalTax: '200', taxDeduction: '0', taxDetail: { pfWage: 13_333.34 },
      employee: { id: 'e1', firstName: 'Ravi', lastName: 'K', employeeCode: 'E1', uan: '1001', esiNumber: '22', pan: 'ABCDE1234F', officeLocation: { name: 'HQ', state: 'Karnataka' } },
    }]);
    const report = await new PayrollStatutoryService({ payrollRun: { findFirst }, payslip: { findMany } } as unknown as PrismaService).forRun('r1', 'o1');
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { payrollRunId: 'r1' } }));
    expect(report).toMatchObject({ month: 8, year: 2026, pf: { members: 1, total: 3200 }, esi: { total: 800 }, professionalTax: [{ location: 'HQ', people: 1, amount: 200 }] });
    expect(report.rows[0]).toMatchObject({ name: 'Ravi K', uan: '1001', pfWage: 13_333.34, gross: 20_000 });
  });
});
