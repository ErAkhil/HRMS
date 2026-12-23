import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { DocumentsService } from './documents.service';

type Row = { id: string; orgId: string; employeeId: string | null; verifiedAt: Date | null; fileName: string; mimeType: string; size: number; data: Uint8Array };
type Where = Record<string, unknown>;

// Enough of Prisma's where semantics (AND, OR, equality, { not: null }) to run the service's real filters.
function matches(row: Row, where: Where): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'AND') return (cond as Where[]).every((w) => matches(row, w));
    if (key === 'OR') return (cond as Where[]).some((w) => matches(row, w));
    const value = row[key as keyof Row];
    if (cond !== null && typeof cond === 'object' && 'not' in cond) return value !== cond.not;
    return value === cond;
  });
}

const doc = (id: string, orgId: string, employeeId: string | null, verifiedAt: Date | null = null): Row =>
  ({ id, orgId, employeeId, verifiedAt, fileName: `${id}.pdf`, mimeType: 'application/pdf', size: 4, data: Buffer.from('%PDF') });

const ROWS = [
  doc('asha-id', 'o1', 'asha'),
  doc('ravi-id', 'o1', 'ravi', new Date()),
  doc('policy', 'o1', null),
  doc('other-org-policy', 'o2', null),
];

function setup() {
  const employeeDocument = {
    findFirst: jest.fn(({ where }: { where: Where }) => Promise.resolve(ROWS.find((r) => matches(r, where)) ?? null)),
    deleteMany: jest.fn(({ where }: { where: Where }) => Promise.resolve({ count: ROWS.filter((r) => matches(r, where)).length })),
    create: jest.fn((args: unknown) => Promise.resolve(args)),
  };
  const employee = { findFirst: jest.fn(({ where }: { where: Where }) => Promise.resolve(where.orgId === 'o1' && ['asha', 'ravi'].includes(where.id as string) ? { id: where.id } : null)) };
  const audit = { log: jest.fn() };
  const service = new DocumentsService({ employeeDocument, employee } as unknown as PrismaService, audit as unknown as AuditService);
  return { service, employeeDocument };
}

const as = (role: JwtPayload['role'], employeeId: string | null, orgId = 'o1') => ({ sub: `u-${employeeId}`, orgId, employeeId, role }) as JwtPayload;

const asha = as('EMPLOYEE', 'asha');
// Ravi manages Asha, which gives him no reach into her papers.
const raviManager = as('MANAGER', 'ravi');
const hr = as('HR_ADMIN', 'neha');
const otherOrgHr = as('HR_ADMIN', 'zed', 'o2');
const otherOrgAdmin = as('SUPER_ADMIN', null, 'o2');

describe('DocumentsService.file', () => {
  it('lets the owner and HR of the same company open a document', async () => {
    const { service } = setup();
    await expect(service.file('asha-id', asha)).resolves.toMatchObject({ fileName: 'asha-id.pdf', mimeType: 'application/pdf' });
    await expect(service.file('asha-id', hr)).resolves.toMatchObject({ fileName: 'asha-id.pdf' });
  });

  it.each([
    ['another employee', as('EMPLOYEE', 'kiran')],
    ['their manager', raviManager],
    ['HR of another company', otherOrgHr],
    ['a super admin of another company', otherOrgAdmin],
    ['an employee without a profile', as('EMPLOYEE', null)],
  ])("refuses %s someone else's document", async (_who, user) => {
    const { service } = setup();
    await expect(service.file('asha-id', user)).rejects.toThrow(NotFoundException);
  });

  it('lets everyone in the company read company documents, and nobody outside it', async () => {
    const { service } = setup();
    for (const user of [asha, raviManager, hr, as('EMPLOYEE', null)]) {
      await expect(service.file('policy', user)).resolves.toMatchObject({ fileName: 'policy.pdf' });
    }
    await expect(service.file('policy', otherOrgHr)).rejects.toThrow(NotFoundException);
    await expect(service.file('other-org-policy', asha)).rejects.toThrow(NotFoundException);
  });
});

describe('DocumentsService.remove', () => {
  it('lets the owner remove an unverified document', async () => {
    const { service } = setup();
    await expect(service.remove('asha-id', asha, 'ip')).resolves.toBeUndefined();
  });

  it('keeps verified and company documents for HR to remove', async () => {
    const { service } = setup();
    await expect(service.remove('ravi-id', raviManager, 'ip')).rejects.toThrow('A verified document can only be removed by HR');
    await expect(service.remove('policy', asha, 'ip')).rejects.toThrow('Only HR can remove company documents');
    await expect(service.remove('ravi-id', hr, 'ip')).resolves.toBeUndefined();
  });

  it("refuses someone else's document as not found", async () => {
    const { service } = setup();
    await expect(service.remove('asha-id', raviManager, 'ip')).rejects.toThrow(NotFoundException);
    await expect(service.remove('asha-id', otherOrgHr, 'ip')).rejects.toThrow(NotFoundException);
  });
});

describe('DocumentsService.upload', () => {
  const pdf = { category: 'ID_PROOF' as const, name: 'PAN', fileName: 'pan.pdf', mimeType: 'application/pdf', dataBase64: Buffer.from('%PDF-1').toString('base64') };

  it('files an employee upload under themselves', async () => {
    const { service, employeeDocument } = setup();
    await service.upload(pdf, asha);
    const [{ data }] = employeeDocument.create.mock.calls[0] as [{ data: Record<string, unknown> }];
    expect(data).toMatchObject({ orgId: 'o1', employeeId: 'asha', size: 6, uploadedBy: 'u-asha' });
  });

  it('stops employees uploading for others or for the company', async () => {
    const { service } = setup();
    await expect(service.upload({ ...pdf, employeeId: 'ravi' }, asha)).rejects.toThrow(ForbiddenException);
    await expect(service.upload({ ...pdf, company: true }, asha)).rejects.toThrow(ForbiddenException);
    await expect(service.upload(pdf, as('EMPLOYEE', null))).rejects.toThrow(BadRequestException);
  });

  it('lets HR upload for people in their own company only, and company documents', async () => {
    const { service, employeeDocument } = setup();
    await service.upload({ ...pdf, employeeId: 'asha' }, hr);
    await service.upload({ ...pdf, category: 'POLICY', company: true }, hr);
    expect(employeeDocument.create.mock.calls.map(([args]) => (args as { data: { employeeId: string | null } }).data.employeeId)).toEqual(['asha', null]);
    await expect(service.upload({ ...pdf, employeeId: 'asha' }, otherOrgHr)).rejects.toThrow(NotFoundException);
  });

  it('rejects a file whose content is not what it claims', async () => {
    const { service, employeeDocument } = setup();
    await expect(service.upload({ ...pdf, dataBase64: Buffer.from('<svg/>').toString('base64') }, asha)).rejects.toThrow('The file content does not match its type');
    expect(employeeDocument.create).not.toHaveBeenCalled();
  });
});
