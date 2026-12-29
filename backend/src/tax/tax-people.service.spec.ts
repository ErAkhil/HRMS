import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { TaxContextService } from './tax-context.service';
import { TaxPeopleService } from './tax-people.service';

const as = (role: JwtPayload['role'], employeeId: string | null = 'me', orgId = 'o1') => ({ sub: 'u1', orgId, employeeId, role }) as JwtPayload;

function setup(opts: { choice?: object | null; cutoff?: string; updated?: number; employee?: object | null } = {}) {
  const db = {
    organization: { findUniqueOrThrow: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) },
    payrollSettings: { findUnique: jest.fn().mockResolvedValue(opts.cutoff ? { regimeCutoff: opts.cutoff } : null) },
    employee: {
      findFirst: jest.fn().mockResolvedValue(opts.employee === undefined ? { id: 'e2', firstName: 'Bo', lastName: 'Ray' } : opts.employee),
      findMany: jest.fn().mockResolvedValue([{ id: 'e2', firstName: 'Bo', lastName: 'Ray', employeeCode: 'E2', title: 'Dev', pan: null, isActive: true }]),
      count: jest.fn().mockResolvedValue(1),
    },
    taxRegimeChoice: {
      findFirst: jest.fn().mockResolvedValue(opts.choice ?? null),
      findMany: jest.fn().mockResolvedValue([{ employeeId: 'e2', regime: 'OLD', changes: 1 }]),
      create: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: opts.updated ?? 1 }),
      upsert: jest.fn().mockResolvedValue({}),
    },
    priorIncome: {
      findMany: jest.fn().mockResolvedValue([{ employeeId: 'e2', gross: '100000', tds: '5000', pf: '0', professionalTax: '0', note: null }]),
      upsert: jest.fn().mockImplementation(({ create }: { create: object }) => Promise.resolve(create)),
    },
    taxDeclaration: {
      groupBy: jest.fn().mockResolvedValue([
        { employeeId: 'e2', status: 'SUBMITTED', _sum: { amount: '20000', approvedAmount: null } },
        { employeeId: 'e2', status: 'APPROVED', _sum: { amount: '50000', approvedAmount: '40000' } },
        { employeeId: 'e2', status: 'REJECTED', _sum: { amount: '9000', approvedAmount: null } },
      ]),
    },
  };
  const audit = { log: jest.fn() };
  const prisma = db as unknown as PrismaService;
  const context = new TaxContextService(prisma);
  const service = new TaxPeopleService(prisma, context, audit as unknown as AuditService);
  return { service, db, audit, context };
}

function onDay(context: TaxContextService, today: string, fy: number) {
  jest.spyOn(context, 'today').mockResolvedValue({ today, fy });
}

describe('TaxPeopleService', () => {
  describe("an employee's own regime", () => {
    it('allows the first change before the cutoff', async () => {
      const { service, db, context } = setup();
      onDay(context, '2026-04-20', 2026);
      const out = await service.setOwnRegime(as('EMPLOYEE'), 'OLD');
      expect(db.taxRegimeChoice.create).toHaveBeenCalledWith({ data: { orgId: 'o1', employeeId: 'me', fy: 2026, regime: 'OLD', changes: 1 } });
      expect(out).toMatchObject({ fy: 2026, cutoff: '2026-04-30' });
    });

    it('refuses after the cutoff day of that FY', async () => {
      const { service, db, context } = setup({ cutoff: '05-31' });
      onDay(context, '2026-06-01', 2026);
      await expect(service.setOwnRegime(as('EMPLOYEE'), 'OLD')).rejects.toThrow(BadRequestException);
      expect(db.taxRegimeChoice.create).not.toHaveBeenCalled();
    });

    it('refuses a second change in the same FY', async () => {
      const { service, db, context } = setup({ choice: { id: 'c1', regime: 'OLD', changes: 1 } });
      onDay(context, '2026-04-02', 2026);
      await expect(service.setOwnRegime(as('EMPLOYEE'), 'NEW')).rejects.toThrow(BadRequestException);
      expect(db.taxRegimeChoice.updateMany).not.toHaveBeenCalled();
    });

    it('counts a change on an HR-set choice, guarded against a change at the same moment', async () => {
      const { service, db, context } = setup({ choice: { id: 'c1', regime: 'OLD', changes: 0 }, updated: 0 });
      onDay(context, '2026-04-02', 2026);
      await expect(service.setOwnRegime(as('EMPLOYEE'), 'NEW')).rejects.toThrow(ConflictException);
      expect(db.taxRegimeChoice.updateMany).toHaveBeenCalledWith({ where: { id: 'c1', changes: 0 }, data: { regime: 'NEW', changes: { increment: 1 }, setById: null } });
    });

    it('does not use up the change when picking the regime already in place', async () => {
      const { service, db, context } = setup();
      onDay(context, '2026-12-29', 2026);
      await expect(service.setOwnRegime(as('EMPLOYEE'), 'NEW')).resolves.toMatchObject({ regime: 'NEW', regimeChanges: 0, canChangeRegime: false });
      expect(db.taxRegimeChoice.create).not.toHaveBeenCalled();
    });
  });

  describe('HR', () => {
    it('sets any regime at any time for someone in the company', async () => {
      const { service, db, audit, context } = setup();
      onDay(context, '2026-12-29', 2026);
      await service.hrSetRegime(as('HR_ADMIN', 'hr'), 'e2', 2026, 'OLD', 'ip');
      expect(db.employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'e2', orgId: 'o1' } }));
      expect(db.taxRegimeChoice.upsert).toHaveBeenCalledWith({
        where: { employeeId_fy: { employeeId: 'e2', fy: 2026 } },
        create: { orgId: 'o1', employeeId: 'e2', fy: 2026, regime: 'OLD', setById: 'u1' },
        update: { regime: 'OLD', setById: 'u1' },
      });
      expect(audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'tax.regime.set' }));
    });

    it("404s another company's employee", async () => {
      const { service, db } = setup({ employee: null });
      await expect(service.hrSetRegime(as('HR_ADMIN', 'hr'), 'x', 2026, 'OLD', 'ip')).rejects.toThrow(NotFoundException);
      await expect(service.setPriorIncome(as('HR_ADMIN', 'hr'), 'x', { fy: 2026, gross: 1, tds: 0, pf: 0, professionalTax: 0 }, 'ip')).rejects.toThrow(NotFoundException);
      expect(db.taxRegimeChoice.upsert).not.toHaveBeenCalled();
      expect(db.priorIncome.upsert).not.toHaveBeenCalled();
    });

    it('cannot override their own regime or enter their own earlier income', async () => {
      const { service, db } = setup({ employee: { id: 'hr', firstName: 'H', lastName: 'R' } });
      await expect(service.hrSetRegime(as('HR_ADMIN', 'hr'), 'hr', 2026, 'OLD', 'ip')).rejects.toThrow(ForbiddenException);
      await expect(service.setPriorIncome(as('SUPER_ADMIN', 'hr'), 'hr', { fy: 2026, gross: 1, tds: 0, pf: 0, professionalTax: 0 }, 'ip')).rejects.toThrow(ForbiddenException);
      expect(db.taxRegimeChoice.upsert).not.toHaveBeenCalled();
      expect(db.priorIncome.upsert).not.toHaveBeenCalled();
    });

    it('saves earlier income once per person and FY', async () => {
      const { service, db } = setup();
      const out = await service.setPriorIncome(as('HR_ADMIN', 'hr'), 'e2', { fy: 2026, gross: 300000, tds: 12000, pf: 5400, professionalTax: 0, note: ' Previous job ' }, 'ip');
      expect(db.priorIncome.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { employeeId_fy: { employeeId: 'e2', fy: 2026 } } }));
      expect(out.priorIncome).toMatchObject({ gross: 300000, tds: 12000, note: 'Previous job' });
    });

    it('lists people in the FY with regime, totals and earlier income', async () => {
      const { service, db } = setup();
      const out = await service.list(as('HR_ADMIN', 'hr'), { fy: 2026, search: 'bo' });
      const args = (db.employee.findMany.mock.calls[0] as [{ where: Record<string, unknown>; orderBy: object[] }])[0];
      expect(args.where).toMatchObject({ orgId: 'o1' });
      expect(args.orderBy.at(-1)).toEqual({ id: 'asc' });
      expect(out).toMatchObject({ fy: 2026, total: 1, page: 1, pageSize: 25 });
      expect(out.items[0]).toMatchObject({ regime: 'OLD', regimeChanges: 1, declared: 70000, approved: 40000, pendingReview: true, priorIncome: { gross: 100000, tds: 5000 } });
    });
  });
});
