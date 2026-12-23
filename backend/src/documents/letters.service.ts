import type { Prisma } from '@prisma/client';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import { toDate, todayIn } from '../leave/leave-dates';
import { isHr } from './documents-scope';
import { fillLetter, letterValues, STARTER_TEMPLATES, unknownPlaceholders } from './letters.logic';
import type { LetterTemplateDto } from './dto/letter-template.dto';
import type { IssueLetterDto } from './dto/issue-letter.dto';
import type { LettersQueryDto } from './dto/letters-query.dto';

const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim();
const PEOPLE_SHOWN = 20;

@Injectable()
export class LettersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  templates(user: JwtPayload) {
    return this.prisma.letterTemplate.findMany({ where: { orgId: user.orgId }, orderBy: [{ name: 'asc' }, { id: 'asc' }] });
  }

  createTemplate(dto: LetterTemplateDto, user: JwtPayload) {
    return this.prisma.letterTemplate.create({ data: { orgId: user.orgId, ...this.checked(dto) } });
  }

  async updateTemplate(id: string, dto: LetterTemplateDto, user: JwtPayload) {
    const { count } = await this.prisma.letterTemplate.updateMany({ where: { id, orgId: user.orgId }, data: this.checked(dto) });
    if (count === 0) throw new NotFoundException('Template not found');
    return this.prisma.letterTemplate.findUniqueOrThrow({ where: { id } });
  }

  async deleteTemplate(id: string, user: JwtPayload) {
    // Letters already issued keep their text; only their link to the template is cleared.
    const { count } = await this.prisma.letterTemplate.deleteMany({ where: { id, orgId: user.orgId } });
    if (count === 0) throw new NotFoundException('Template not found');
  }

  async addStarterTemplates(user: JwtPayload) {
    return this.prisma.$transaction(async (tx) => {
      if (await tx.letterTemplate.count({ where: { orgId: user.orgId } })) throw new ConflictException('Starter templates are only added when there are no templates yet');
      await tx.letterTemplate.createMany({ data: STARTER_TEMPLATES.map((t) => ({ ...t, orgId: user.orgId })) });
      return tx.letterTemplate.findMany({ where: { orgId: user.orgId }, orderBy: [{ name: 'asc' }, { id: 'asc' }] });
    });
  }

  private checked(dto: LetterTemplateDto) {
    const unknown = unknownPlaceholders(dto.body);
    if (unknown.length) throw new BadRequestException(`Unknown placeholders: ${unknown.map((name) => `{{${name}}}`).join(', ')}`);
    return { name: dto.name.trim(), kind: dto.kind, body: dto.body };
  }

  /** HR: people to issue letters to, including those who have left, since they need relieving letters. */
  async people(search: string | undefined, user: JwtPayload) {
    const words = search?.trim().split(/\s+/).filter(Boolean) ?? [];
    const where: Prisma.EmployeeWhereInput = {
      orgId: user.orgId,
      AND: words.map((word) => {
        const contains = { contains: word, mode: 'insensitive' as const };
        return { OR: [{ firstName: contains }, { lastName: contains }, { employeeCode: contains }, { email: contains }] };
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.employee.findMany({
        where,
        select: { id: true, firstName: true, lastName: true, employeeCode: true, title: true, isActive: true },
        orderBy: [{ isActive: 'desc' }, { firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
        take: PEOPLE_SHOWN,
      }),
      this.prisma.employee.count({ where }),
    ]);
    return { total, items: rows.map((e) => ({ id: e.id, name: fullName(e), code: e.employeeCode, title: e.title, isActive: e.isActive })) };
  }

  async preview(dto: IssueLetterDto, user: JwtPayload) {
    const { template, body } = await this.fill(dto, user);
    return { title: template.name, kind: template.kind, body };
  }

  async issue(dto: IssueLetterDto, user: JwtPayload, ipAddress: string) {
    const { template, body } = await this.fill(dto, user);
    const letter = await this.prisma.issuedLetter.create({
      data: { orgId: user.orgId, employeeId: dto.employeeId, templateId: template.id, kind: template.kind, title: template.name, body, issuedBy: user.sub },
      select: { id: true },
    });
    await this.audit.log(user, { action: 'letter.issued', resource: `IssuedLetter ${letter.id}`, details: `${template.name} for employee ${dto.employeeId}`, ipAddress });
    return letter;
  }

  private async fill(dto: IssueLetterDto, user: JwtPayload) {
    const [template, employee, org, issuerName] = await Promise.all([
      this.prisma.letterTemplate.findFirst({ where: { id: dto.templateId, orgId: user.orgId } }),
      this.prisma.employee.findFirst({
        where: { id: dto.employeeId, orgId: user.orgId },
        select: {
          firstName: true, lastName: true, employeeCode: true, title: true, startDate: true, endDate: true, salary: true,
          department: { select: { name: true } },
          manager: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.organization.findUniqueOrThrow({ where: { id: user.orgId }, select: { name: true, timezone: true } }),
      this.nameOf(user.sub, user.orgId),
    ]);
    if (!template) throw new NotFoundException('Template not found');
    if (!employee) throw new NotFoundException('Employee not found');
    const values = letterValues({
      employee: { ...employee, salary: Number(employee.salary) },
      companyName: org.name,
      issuerName: issuerName ?? user.email,
      today: toDate(todayIn(org.timezone)),
    });
    return { template, body: fillLetter(template.body, values) };
  }

  private async nameOf(userId: string, orgId: string) {
    const person = await this.prisma.employee.findFirst({ where: { userId, orgId }, select: { firstName: true, lastName: true } });
    return person ? fullName(person) : null;
  }

  /** HR sees every issued letter in the company; anyone else only their own. */
  async list(query: LettersQueryDto, user: JwtPayload) {
    const { window, ...position } = paging(query);
    if (!isHr(user) && !user.employeeId) return { items: [], total: 0, ...position };
    const where: Prisma.IssuedLetterWhereInput = isHr(user)
      ? { orgId: user.orgId, ...(query.employeeId ? { employeeId: query.employeeId } : {}) }
      : { orgId: user.orgId, employeeId: user.employeeId as string };
    const [items, total] = await Promise.all([
      this.prisma.issuedLetter.findMany({
        where,
        select: { id: true, kind: true, title: true, issuedAt: true, employeeId: true, employee: { select: { firstName: true, lastName: true, employeeCode: true } } },
        orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
        ...window,
      }),
      this.prisma.issuedLetter.count({ where }),
    ]);
    return { items, total, ...position };
  }

  async get(id: string, user: JwtPayload) {
    if (!isHr(user) && !user.employeeId) throw new NotFoundException('Letter not found');
    const letter = await this.prisma.issuedLetter.findFirst({
      where: isHr(user) ? { id, orgId: user.orgId } : { id, orgId: user.orgId, employeeId: user.employeeId as string },
      include: { employee: { select: { firstName: true, lastName: true } }, org: { select: { name: true } } },
    });
    if (!letter) throw new NotFoundException('Letter not found');
    const issuerName = await this.nameOf(letter.issuedBy, user.orgId);
    return {
      id: letter.id,
      kind: letter.kind,
      title: letter.title,
      body: letter.body,
      issuedAt: letter.issuedAt,
      employeeName: fullName(letter.employee),
      companyName: letter.org.name,
      issuerName: issuerName ?? '',
    };
  }
}
