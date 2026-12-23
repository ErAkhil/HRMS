import type { Prisma } from '@prisma/client';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import { decodeUpload, sanitizeFileName } from './documents.logic';
import { isHr, readableDocuments } from './documents-scope';
import type { UploadDocumentDto } from './dto/upload-document.dto';
import type { DocumentsQueryDto } from './dto/documents-query.dto';

// Lists never carry the file itself.
const LISTED = {
  id: true,
  employeeId: true,
  category: true,
  name: true,
  fileName: true,
  mimeType: true,
  size: true,
  verifiedAt: true,
  createdAt: true,
  employee: { select: { firstName: true, lastName: true, employeeCode: true } },
} satisfies Prisma.EmployeeDocumentSelect;

const NEWEST: Prisma.EmployeeDocumentOrderByWithRelationInput[] = [{ createdAt: 'desc' }, { id: 'desc' }];

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** The caller's own documents and the company's, newest first. */
  async mine(user: JwtPayload) {
    const [mine, company] = await Promise.all([
      user.employeeId
        ? this.prisma.employeeDocument.findMany({ where: { orgId: user.orgId, employeeId: user.employeeId }, select: LISTED, orderBy: NEWEST })
        : Promise.resolve([]),
      this.prisma.employeeDocument.findMany({ where: { orgId: user.orgId, employeeId: null }, select: LISTED, orderBy: NEWEST }),
    ]);
    return { mine, company, hasProfile: !!user.employeeId };
  }

  /** HR: one page of every person's documents in the company. */
  async list(query: DocumentsQueryDto, user: JwtPayload) {
    const { window, ...position } = paging(query);
    const where: Prisma.EmployeeDocumentWhereInput = {
      orgId: user.orgId,
      employeeId: query.employeeId ?? { not: null },
      ...(query.category ? { category: query.category } : {}),
      ...(query.status === 'verified' ? { verifiedAt: { not: null } } : {}),
      ...(query.status === 'unverified' ? { verifiedAt: null } : {}),
    };
    const [items, total, unverified] = await Promise.all([
      this.prisma.employeeDocument.findMany({ where, select: LISTED, orderBy: NEWEST, ...window }),
      this.prisma.employeeDocument.count({ where }),
      this.prisma.employeeDocument.count({ where: { orgId: user.orgId, employeeId: { not: null }, verifiedAt: null } }),
    ]);
    return { items, total, ...position, unverified };
  }

  async upload(dto: UploadDocumentDto, user: JwtPayload) {
    const employeeId = await this.ownerFor(dto, user);
    const decoded = decodeUpload(dto.mimeType, dto.dataBase64);
    if (!decoded.ok) throw new BadRequestException(decoded.error);

    return this.prisma.employeeDocument.create({
      data: {
        orgId: user.orgId,
        employeeId,
        category: dto.category,
        name: dto.name.trim(),
        fileName: sanitizeFileName(dto.fileName, decoded.mimeType),
        mimeType: decoded.mimeType,
        size: decoded.bytes.length,
        data: new Uint8Array(decoded.bytes),
        uploadedBy: user.sub,
      },
      select: LISTED,
    });
  }

  /** Whose document this upload becomes: null for a company document. */
  private async ownerFor(dto: UploadDocumentDto, user: JwtPayload): Promise<string | null> {
    if (!isHr(user)) {
      if (dto.company) throw new ForbiddenException('Only HR can add company documents');
      if (!user.employeeId) throw new BadRequestException('Your account has no employee profile, so there is nobody to file this under');
      if (dto.employeeId && dto.employeeId !== user.employeeId) throw new ForbiddenException('You can only upload your own documents');
      return user.employeeId;
    }
    return this.hrOwnerFor(dto, user);
  }

  private async hrOwnerFor(dto: UploadDocumentDto, user: JwtPayload): Promise<string | null> {
    if (dto.company) {
      if (dto.employeeId) throw new BadRequestException('A company document cannot belong to one person');
      return null;
    }
    const target = dto.employeeId ?? user.employeeId;
    if (!target) throw new BadRequestException('Choose the employee this document belongs to');
    const employee = await this.prisma.employee.findFirst({ where: { id: target, orgId: user.orgId }, select: { id: true } });
    if (!employee) throw new NotFoundException('Employee not found');
    return employee.id;
  }

  async file(id: string, user: JwtPayload) {
    const doc = await this.prisma.employeeDocument.findFirst({
      where: { AND: [readableDocuments(user), { id }] },
      select: { fileName: true, mimeType: true, size: true, data: true },
    });
    if (!doc) throw new NotFoundException('Document not found');
    return { ...doc, fileName: sanitizeFileName(doc.fileName, doc.mimeType) };
  }

  async verify(id: string, user: JwtPayload, ipAddress: string) {
    const { count } = await this.prisma.employeeDocument.updateMany({
      where: { id, orgId: user.orgId, employeeId: { not: null }, verifiedAt: null },
      data: { verifiedAt: new Date(), verifiedBy: user.sub },
    });
    if (count === 0) {
      const doc = await this.prisma.employeeDocument.findFirst({ where: { id, orgId: user.orgId }, select: { employeeId: true } });
      if (!doc) throw new NotFoundException('Document not found');
      throw new ConflictException(doc.employeeId ? 'Document is already verified' : 'Company documents are not verified');
    }
    await this.audit.log(user, { action: 'document.verified', resource: `EmployeeDocument ${id}`, ipAddress });
    return this.prisma.employeeDocument.findUniqueOrThrow({ where: { id }, select: LISTED });
  }

  async remove(id: string, user: JwtPayload, ipAddress: string) {
    const where: Prisma.EmployeeDocumentWhereInput | null = isHr(user)
      ? { id, orgId: user.orgId }
      : user.employeeId ? { id, orgId: user.orgId, employeeId: user.employeeId, verifiedAt: null } : null;
    const { count } = where ? await this.prisma.employeeDocument.deleteMany({ where }) : { count: 0 };
    if (count === 0) {
      const visible = await this.prisma.employeeDocument.findFirst({
        where: { AND: [readableDocuments(user), { id }] },
        select: { employeeId: true, verifiedAt: true },
      });
      if (!visible) throw new NotFoundException('Document not found');
      throw new ForbiddenException(visible.employeeId ? 'A verified document can only be removed by HR' : 'Only HR can remove company documents');
    }
    await this.audit.log(user, { action: 'document.deleted', resource: `EmployeeDocument ${id}`, ipAddress });
  }
}
