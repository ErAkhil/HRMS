import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { DeclarationStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import { TaxContextService } from './tax-context.service';
import { rentFields, reviewDecision, toDeclaration } from './tax.logic';
import type { CreateDeclarationDto, DeclarationsQueryDto, ReviewDeclarationDto, UpdateDeclarationDto } from './dto/tax.dto';

const WITH_DOCUMENT = { document: { select: { name: true } } } as const;
const fullName = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`.trim();

@Injectable()
export class TaxDeclarationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly context: TaxContextService,
    private readonly audit: AuditService,
  ) {}

  /** A proof must be one of the caller's own files in their own company. */
  private async assertOwnDocument(user: JwtPayload, employeeId: string, documentId: string) {
    const doc = await this.prisma.employeeDocument.findFirst({ where: { id: documentId, orgId: user.orgId, employeeId }, select: { id: true } });
    if (!doc) throw new NotFoundException('Proof document not found among your documents');
  }

  async create(user: JwtPayload, dto: CreateDeclarationDto) {
    const employeeId = this.context.ownEmployee(user);
    if (dto.documentId) await this.assertOwnDocument(user, employeeId, dto.documentId);
    const { fy } = await this.context.today(user.orgId);
    const row = await this.prisma.taxDeclaration.create({
      data: {
        orgId: user.orgId,
        employeeId,
        fy,
        section: dto.section,
        amount: dto.amount,
        description: dto.description?.trim() || null,
        ...rentFields(dto.section, dto.metroCity, dto.landlordPan),
        documentId: dto.documentId ?? null,
      },
      include: WITH_DOCUMENT,
    });
    return toDeclaration(row);
  }

  private async ownSubmitted(user: JwtPayload, id: string) {
    const employeeId = this.context.ownEmployee(user);
    const row = await this.prisma.taxDeclaration.findFirst({ where: { id, orgId: user.orgId, employeeId } });
    if (!row) throw new NotFoundException('Declaration not found');
    if (row.status !== 'SUBMITTED') throw new ConflictException(`This declaration is already ${row.status.toLowerCase()} and can no longer be changed`);
    return { row, employeeId };
  }

  async update(user: JwtPayload, id: string, dto: UpdateDeclarationDto) {
    const { row, employeeId } = await this.ownSubmitted(user, id);
    if (dto.documentId) await this.assertOwnDocument(user, employeeId, dto.documentId);
    const section = dto.section ?? row.section;
    const data: Prisma.TaxDeclarationUncheckedUpdateManyInput = {
      section,
      ...(dto.amount !== undefined ? { amount: dto.amount } : {}),
      ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
      ...rentFields(section, dto.metroCity ?? row.metroCity, dto.landlordPan === undefined ? row.landlordPan : dto.landlordPan),
      ...(dto.documentId !== undefined ? { documentId: dto.documentId } : {}),
    };
    // The status check is repeated in the write so a review that lands in between wins.
    const { count } = await this.prisma.taxDeclaration.updateMany({ where: { id, orgId: user.orgId, employeeId, status: 'SUBMITTED' }, data });
    if (count === 0) throw new ConflictException('This declaration was reviewed in the meantime and can no longer be changed');
    const saved = await this.prisma.taxDeclaration.findUniqueOrThrow({ where: { id }, include: WITH_DOCUMENT });
    return toDeclaration(saved);
  }

  async remove(user: JwtPayload, id: string) {
    const { employeeId } = await this.ownSubmitted(user, id);
    const { count } = await this.prisma.taxDeclaration.deleteMany({ where: { id, orgId: user.orgId, employeeId, status: 'SUBMITTED' } });
    if (count === 0) throw new ConflictException('This declaration was reviewed in the meantime and can no longer be deleted');
    return { id, deleted: true };
  }

  /** HR's review queue. Their own declarations are left out: someone else reviews those. */
  async list(user: JwtPayload, query: DeclarationsQueryDto) {
    const fy = query.fy ?? (await this.context.today(user.orgId)).fy;
    if (query.employeeId) await this.context.orgEmployee(user, query.employeeId);
    const { window, ...position } = paging(query);
    const search = query.search?.trim();
    const employee: Prisma.EmployeeWhereInput = {
      orgId: user.orgId,
      ...(search
        ? { OR: [{ firstName: { contains: search, mode: 'insensitive' } }, { lastName: { contains: search, mode: 'insensitive' } }, { employeeCode: { contains: search, mode: 'insensitive' } }] }
        : {}),
    };
    const base: Prisma.TaxDeclarationWhereInput = {
      orgId: user.orgId,
      fy,
      employee,
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      ...(user.employeeId ? { NOT: { employeeId: user.employeeId } } : {}),
    };
    const where = { ...base, ...(query.status ? { status: query.status } : {}) };
    const [rows, total, grouped] = await Promise.all([
      this.prisma.taxDeclaration.findMany({
        where,
        include: { ...WITH_DOCUMENT, employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...window,
      }),
      this.prisma.taxDeclaration.count({ where }),
      this.prisma.taxDeclaration.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
    ]);
    const counts: Record<DeclarationStatus, number> = { SUBMITTED: 0, APPROVED: 0, REJECTED: 0 };
    for (const g of grouped) counts[g.status] = g._count._all;
    return {
      items: rows.map((r) => ({ ...toDeclaration(r), employee: { id: r.employee.id, name: fullName(r.employee), employeeCode: r.employee.employeeCode } })),
      total,
      ...position,
      counts,
    };
  }

  /** HR approves (optionally for less) or rejects; a decision can be revised, but never on one's own declaration. */
  async review(user: JwtPayload, id: string, dto: ReviewDeclarationDto, ip: string) {
    const row = await this.prisma.taxDeclaration.findFirst({
      where: { id, orgId: user.orgId },
      include: { employee: { select: { firstName: true, lastName: true } } },
    });
    if (!row) throw new NotFoundException('Declaration not found');
    if (user.employeeId && row.employeeId === user.employeeId) throw new ForbiddenException('You cannot review your own declaration');

    let decision: ReturnType<typeof reviewDecision>;
    try {
      decision = reviewDecision(Number(row.amount), dto.status, dto.approvedAmount, dto.reviewNote);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    const { approvedAmount, note } = decision;

    const saved = await this.prisma.taxDeclaration.update({
      where: { id },
      data: { status: dto.status, approvedAmount, reviewNote: note, reviewedById: user.sub, reviewedAt: new Date() },
      include: WITH_DOCUMENT,
    });
    await this.audit.log(user, {
      action: dto.status === 'APPROVED' ? 'tax.declaration.approved' : 'tax.declaration.rejected',
      resource: `TaxDeclaration ${id}`,
      details: `${dto.status === 'APPROVED' ? `Approved ${approvedAmount}` : 'Rejected'} of ${Number(row.amount)} (${row.section}, FY ${row.fy}) for ${fullName(row.employee)}`,
      ipAddress: ip,
    });
    return toDeclaration(saved);
  }
}
