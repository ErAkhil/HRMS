import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { TaxContextService } from './tax-context.service';
import { TaxDeclarationsService } from './tax-declarations.service';

const as = (role: JwtPayload['role'], employeeId: string | null = 'me', orgId = 'o1') => ({ sub: 'u1', orgId, employeeId, role }) as JwtPayload;
const decl = (over: Record<string, unknown> = {}) => ({
  id: 'd1', orgId: 'o1', employeeId: 'me', fy: 2026, section: 'SEC_80C', amount: 150000, approvedAmount: null, status: 'SUBMITTED',
  description: null, metroCity: null, landlordPan: null, documentId: null, document: null, reviewNote: null, reviewedAt: null,
  createdAt: new Date('2026-12-01T00:00:00Z'), employee: { id: 'me', firstName: 'Ann', lastName: 'Lee', employeeCode: 'E1' }, ...over,
});

function setup(found: ReturnType<typeof decl> | null = decl(), opts: { doc?: object | null; count?: number } = {}) {
  const db = {
    organization: { findUniqueOrThrow: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) },
    employeeDocument: { findFirst: jest.fn().mockResolvedValue(opts.doc === undefined ? { id: 'doc1' } : opts.doc) },
    employee: { findFirst: jest.fn().mockResolvedValue({ id: 'e2', firstName: 'B', lastName: 'C' }) },
    taxDeclaration: {
      create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve(decl(data))),
      findFirst: jest.fn().mockResolvedValue(found),
      findUniqueOrThrow: jest.fn().mockResolvedValue(decl({ amount: 9000 })),
      findMany: jest.fn().mockResolvedValue([decl({ employeeId: 'e2', employee: { id: 'e2', firstName: 'Bo', lastName: 'Ray', employeeCode: 'E2' } })]),
      count: jest.fn().mockResolvedValue(1),
      groupBy: jest.fn().mockResolvedValue([{ status: 'SUBMITTED', _count: { _all: 3 } }, { status: 'APPROVED', _count: { _all: 2 } }]),
      updateMany: jest.fn().mockResolvedValue({ count: opts.count ?? 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: opts.count ?? 1 }),
      update: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve(decl(data))),
    },
  };
  const audit = { log: jest.fn() };
  const prisma = db as unknown as PrismaService;
  const service = new TaxDeclarationsService(prisma, new TaxContextService(prisma), audit as unknown as AuditService);
  return { service, db, audit };
}

describe('TaxDeclarationsService', () => {
  describe('own declarations', () => {
    it('files a declaration under the caller for the current FY in the company time zone', async () => {
      const { service, db } = setup();
      const out = await service.create(as('EMPLOYEE'), { section: 'SEC_80C', amount: 150000, landlordPan: 'ABCDE1234F' });
      const { data } = (db.taxDeclaration.create.mock.calls[0] as [{ data: Record<string, unknown> }])[0];
      expect(data).toMatchObject({ orgId: 'o1', employeeId: 'me', section: 'SEC_80C', amount: 150000, landlordPan: null, metroCity: null });
      expect(typeof data.fy).toBe('number');
      expect(out.amount).toBe(150000);
    });

    it("refuses a proof that isn't one of the caller's own documents", async () => {
      const { service, db } = setup(decl(), { doc: null });
      await expect(service.create(as('EMPLOYEE'), { section: 'SEC_80C', amount: 1, documentId: 'theirs' })).rejects.toThrow(NotFoundException);
      expect(db.employeeDocument.findFirst).toHaveBeenCalledWith({ where: { id: 'theirs', orgId: 'o1', employeeId: 'me' }, select: { id: true } });
      expect(db.taxDeclaration.create).not.toHaveBeenCalled();
    });

    it('needs an employee profile', async () => {
      const { service } = setup();
      await expect(service.create(as('SUPER_ADMIN', null), { section: 'SEC_80C', amount: 1 })).rejects.toThrow(BadRequestException);
    });

    it("finds only the caller's own declaration in their own company", async () => {
      const { service, db } = setup(null);
      await expect(service.update(as('HR_ADMIN'), 'd1', { amount: 5 })).rejects.toThrow(NotFoundException);
      await expect(service.remove(as('EMPLOYEE'), 'd1')).rejects.toThrow(NotFoundException);
      expect(db.taxDeclaration.findFirst).toHaveBeenCalledWith({ where: { id: 'd1', orgId: 'o1', employeeId: 'me' } });
      expect(db.taxDeclaration.updateMany).not.toHaveBeenCalled();
    });

    it.each(['APPROVED', 'REJECTED'])('cannot change or delete a %s declaration', async (status) => {
      const { service, db } = setup(decl({ status }));
      await expect(service.update(as('EMPLOYEE'), 'd1', { amount: 5 })).rejects.toThrow(ConflictException);
      await expect(service.remove(as('EMPLOYEE'), 'd1')).rejects.toThrow(ConflictException);
      expect(db.taxDeclaration.updateMany).not.toHaveBeenCalled();
      expect(db.taxDeclaration.deleteMany).not.toHaveBeenCalled();
    });

    it('edits only while still submitted, even if reviewed in between', async () => {
      const { service, db } = setup(decl(), { count: 0 });
      await expect(service.update(as('EMPLOYEE'), 'd1', { amount: 9000 })).rejects.toThrow(ConflictException);
      expect(db.taxDeclaration.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'd1', orgId: 'o1', employeeId: 'me', status: 'SUBMITTED' } }));
    });

    it('clears rent fields when the section moves away from rent', async () => {
      const { service, db } = setup(decl({ section: 'RENT_HRA', metroCity: true, landlordPan: 'ABCDE1234F' }));
      await service.update(as('EMPLOYEE'), 'd1', { section: 'SEC_80D', documentId: null });
      expect(db.taxDeclaration.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { section: 'SEC_80D', metroCity: null, landlordPan: null, documentId: null } }));
    });

    it('deletes a submitted declaration', async () => {
      const { service } = setup();
      await expect(service.remove(as('EMPLOYEE'), 'd1')).resolves.toEqual({ id: 'd1', deleted: true });
    });
  });

  describe('review', () => {
    it('approves the full amount by default and logs it', async () => {
      const { service, db, audit } = setup(decl({ employeeId: 'e2' }));
      const out = await service.review(as('HR_ADMIN', 'hr'), 'd1', { status: 'APPROVED' }, 'ip');
      expect(db.taxDeclaration.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'd1', orgId: 'o1' } }));
      expect(db.taxDeclaration.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'APPROVED', approvedAmount: 150000, reviewedById: 'u1' }) as object }));
      expect(out.status).toBe('APPROVED');
      expect(audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'tax.declaration.approved' }));
    });

    it.each(['HR_ADMIN', 'SUPER_ADMIN'] as const)('never lets a %s review their own declaration', async (role) => {
      const { service, db } = setup(decl({ employeeId: 'me' }));
      await expect(service.review(as(role), 'd1', { status: 'APPROVED' }, 'ip')).rejects.toThrow(ForbiddenException);
      expect(db.taxDeclaration.update).not.toHaveBeenCalled();
    });

    it("can't reach another company's declaration", async () => {
      const { service, db } = setup(null);
      await expect(service.review(as('HR_ADMIN', 'hr', 'o2'), 'd1', { status: 'APPROVED' }, 'ip')).rejects.toThrow(NotFoundException);
      expect(db.taxDeclaration.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'd1', orgId: 'o2' } }));
    });

    it('refuses approving more than declared, and rejecting without a reason', async () => {
      const { service, db } = setup(decl({ employeeId: 'e2' }));
      await expect(service.review(as('HR_ADMIN', 'hr'), 'd1', { status: 'APPROVED', approvedAmount: 200000 }, 'ip')).rejects.toThrow(BadRequestException);
      await expect(service.review(as('HR_ADMIN', 'hr'), 'd1', { status: 'REJECTED', reviewNote: '  ' }, 'ip')).rejects.toThrow(BadRequestException);
      expect(db.taxDeclaration.update).not.toHaveBeenCalled();
    });

    it('rejects with a note and no approved amount', async () => {
      const { service, db } = setup(decl({ employeeId: 'e2' }));
      await service.review(as('HR_ADMIN', 'hr'), 'd1', { status: 'REJECTED', approvedAmount: 5, reviewNote: 'No receipt' }, 'ip');
      expect(db.taxDeclaration.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'REJECTED', approvedAmount: null, reviewNote: 'No receipt' }) as object }));
    });
  });

  describe('HR list', () => {
    it('pages the company FY, leaves out their own and counts every status', async () => {
      const { service, db } = setup();
      const out = await service.list(as('HR_ADMIN', 'hr'), { fy: 2026, status: 'SUBMITTED', page: 2, pageSize: 10, search: 'bo' });
      const args = (db.taxDeclaration.findMany.mock.calls[0] as [{ where: Record<string, unknown>; skip: number; orderBy: unknown[] }])[0];
      expect(args.where).toMatchObject({ orgId: 'o1', fy: 2026, status: 'SUBMITTED', NOT: { employeeId: 'hr' }, employee: { orgId: 'o1' } });
      expect(args.skip).toBe(10);
      expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
      const countsWhere = (db.taxDeclaration.groupBy.mock.calls[0] as [{ where: Record<string, unknown> }])[0].where;
      expect(countsWhere).not.toHaveProperty('status');
      expect(out).toMatchObject({ total: 1, page: 2, pageSize: 10, counts: { SUBMITTED: 3, APPROVED: 2, REJECTED: 0 } });
      expect(out.items[0].employee).toEqual({ id: 'e2', name: 'Bo Ray', employeeCode: 'E2' });
    });

    it("404s an employee filter from another company", async () => {
      const { service, db } = setup();
      db.employee.findFirst.mockResolvedValue(null);
      await expect(service.list(as('HR_ADMIN', 'hr'), { employeeId: 'other' })).rejects.toThrow(NotFoundException);
      expect(db.employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'other', orgId: 'o1' } }));
    });
  });
});
