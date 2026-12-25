import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateDepartmentDto, UpdateDepartmentDto } from './dto/create-department.dto';
import { deleteRefusal, lockDepartmentNames, sameName } from './department-names';

const DEFAULT_COLOR = '#6366F1';
const SAMPLE_SIZE = 4;

@Injectable()
export class DepartmentsService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  async getAll(user: JwtPayload) {
    const departments = await this.prisma.department.findMany({
      where: { orgId: user.orgId },
      include: {
        employees: {
          where: { isActive: true },
          select: { id: true, avatarUrl: true, firstName: true, lastName: true },
          orderBy: [{ firstName: 'asc' }, { id: 'asc' }],
          take: SAMPLE_SIZE,
        },
        _count: { select: { employees: { where: { isActive: true } } } },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });

    const headIds = departments
      .map((d) => d.headId)
      .filter((id): id is string => !!id);

    const heads =
      headIds.length > 0
        ? await this.prisma.employee.findMany({
            where: { id: { in: headIds }, orgId: user.orgId },
            select: { id: true, firstName: true, lastName: true, title: true, avatarUrl: true },
          })
        : [];
    const headMap = new Map(heads.map((h) => [h.id, h]));

    return departments.map((dept) => ({
      id: dept.id,
      name: dept.name,
      description: dept.description,
      color: dept.color,
      headId: dept.headId,
      head: dept.headId ? (headMap.get(dept.headId) ?? null) : null,
      employeeCount: dept._count.employees,
      sampleEmployees: dept.employees,
      createdAt: dept.createdAt.toISOString(),
    }));
  }

  async getWithEmployees(id: string, user: JwtPayload) {
    const dept = await this.prisma.department.findFirst({
      where: { id, orgId: user.orgId },
      include: {
        employees: {
          where: { isActive: true },
          select: {
            id: true, firstName: true, lastName: true, title: true,
            avatarUrl: true, email: true, employeeCode: true,
            employmentType: true, startDate: true,
          },
          orderBy: { firstName: 'asc' },
        },
      },
    });

    if (!dept) throw new NotFoundException('Department not found');

    return {
      ...dept,
      employees: dept.employees.map((e) => ({ ...e, startDate: e.startDate.toISOString() })),
    };
  }

  async create(dto: CreateDepartmentDto, user: JwtPayload, ipAddress: string) {
    if (dto.headId) {
      const head = await this.prisma.employee.findFirst({
        where: { id: dto.headId, orgId: user.orgId, isActive: true },
      });
      if (!head) throw new NotFoundException('Selected head employee not found');
    }

    const dept = await this.prisma.$transaction(async (tx) => {
      await lockDepartmentNames(tx, user.orgId);
      const existing = await tx.department.findFirst({ where: sameName(user.orgId, dto.name), select: { name: true } });
      if (existing) throw new ConflictException(`Department "${existing.name}" already exists`);
      return tx.department.create({
        data: {
          name: dto.name,
          description: dto.description ?? null,
          color: dto.color ?? DEFAULT_COLOR,
          headId: dto.headId ?? null,
          orgId: user.orgId,
        },
      });
    });

    await this.audit.log(user, {
      action: 'department.created',
      resource: `Department: ${dept.name}`,
      details: `Created department "${dept.name}"`,
      ipAddress,
    });

    return dept;
  }

  async update(id: string, dto: UpdateDepartmentDto, user: JwtPayload, ipAddress: string) {
    const current = await this.prisma.department.findFirst({
      where: { id, orgId: user.orgId },
    });
    if (!current) throw new NotFoundException('Department not found');

    // The edit form sends the head back unchanged, and a head who has left must not block renaming the department.
    if (dto.headId && dto.headId !== current.headId) {
      const head = await this.prisma.employee.findFirst({
        where: { id: dto.headId, orgId: user.orgId, isActive: true },
      });
      if (!head) throw new NotFoundException('Selected head employee not found');
    }

    const dept = await this.prisma.$transaction(async (tx) => {
      if (dto.name !== undefined && dto.name !== current.name) {
        await lockDepartmentNames(tx, user.orgId);
        const conflict = await tx.department.findFirst({ where: sameName(user.orgId, dto.name, id), select: { name: true } });
        if (conflict) throw new ConflictException(`Department "${conflict.name}" already exists`);
      }
      return tx.department.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.description !== undefined && { description: dto.description || null }),
          ...(dto.color !== undefined && { color: dto.color || DEFAULT_COLOR }),
          // Empty string is the explicit "remove head" signal from the edit form.
          ...(dto.headId !== undefined && { headId: dto.headId || null }),
        },
      });
    });

    await this.audit.log(user, {
      action: 'department.updated',
      resource: `Department: ${dept.name}`,
      details: `Updated department "${dept.name}"`,
      ipAddress,
    });

    return dept;
  }

  /**
   * Refused while active people or live announcements point at the department: an announcement aimed at it would
   * otherwise reach nobody, and widening it to everyone could expose it. People who left and expired announcements
   * (shown to nobody but HR) only lose the link.
   */
  async delete(id: string, user: JwtPayload, ipAddress: string) {
    const now = new Date();
    const name = await this.prisma.$transaction(async (tx) => {
      // Locks the department, so nobody can be moved into it while it is checked and deleted.
      const [dept] = await tx.$queryRaw<{ name: string }[]>`SELECT name FROM departments WHERE id = ${id} AND "orgId" = ${user.orgId} FOR UPDATE`;
      if (!dept) throw new NotFoundException('Department not found');
      const [active, announcements] = await Promise.all([
        tx.employee.count({ where: { orgId: user.orgId, departmentId: id, isActive: true } }),
        tx.announcement.count({ where: { orgId: user.orgId, departmentId: id, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } }),
      ]);
      const refusal = deleteRefusal(dept.name, active, announcements);
      if (refusal) throw new BadRequestException(refusal);
      await tx.employee.updateMany({ where: { orgId: user.orgId, departmentId: id }, data: { departmentId: null } });
      await tx.announcement.updateMany({ where: { orgId: user.orgId, departmentId: id, expiresAt: { lte: now } }, data: { departmentId: null } });
      await tx.department.delete({ where: { id } });
      return dept.name;
    });

    await this.audit.log(user, {
      action: 'department.deleted',
      resource: `Department: ${name}`,
      details: `Deleted department "${name}"`,
      ipAddress,
    });
  }
}
