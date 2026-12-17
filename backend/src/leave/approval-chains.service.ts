import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { chainProblem } from './approval-routing.logic';
import type { ApprovalChainDto } from './dto/approval-chain.dto';

const APPROVER_ROLES: UserRole[] = ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'];

@Injectable()
export class ApprovalChainsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async list(orgId: string) {
    const rows = await this.prisma.approvalChain.findMany({
      where: { orgId },
      include: { steps: { orderBy: { position: 'asc' } }, _count: { select: { employees: { where: { isActive: true } } } } },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
    return rows.map(({ _count, steps, ...c }) => ({
      ...c,
      employeeCount: _count.employees,
      steps: steps.map((s) => ({ kind: s.kind, role: s.role, userId: s.userId, autoApprove: s.autoApprove })),
    }));
  }

  /** People who can be named on a USER level: anyone in an approving role. */
  async approvers(orgId: string) {
    const users = await this.prisma.user.findMany({
      where: { orgId, isActive: true, role: { in: APPROVER_ROLES } },
      select: { id: true, email: true, role: true, employee: { select: { firstName: true, lastName: true, title: true } } },
    });
    return users
      .map((u) => ({ id: u.id, role: u.role, name: u.employee ? `${u.employee.firstName} ${u.employee.lastName}` : u.email, title: u.employee?.title ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async employees(orgId: string) {
    return this.prisma.employee.findMany({
      where: { orgId, isActive: true },
      select: { id: true, firstName: true, lastName: true, title: true, approvalChainId: true, department: { select: { name: true } } },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
  }

  private async validate(dto: ApprovalChainDto, orgId: string) {
    const problem = chainProblem(dto.steps);
    if (problem) throw new BadRequestException(problem);
    const named = dto.steps.filter((s) => s.kind === 'USER').map((s) => s.userId ?? '');
    if (named.length) {
      const ok = await this.prisma.user.count({ where: { orgId, id: { in: named }, isActive: true, role: { in: APPROVER_ROLES } } });
      if (ok !== new Set(named).size) throw new BadRequestException('Named approvers must be active managers or admins in your organization');
    }
  }

  async save(dto: ApprovalChainDto, user: JwtPayload, ip: string, id?: string) {
    await this.validate(dto, user.orgId);
    const existing = id ? await this.prisma.approvalChain.findFirst({ where: { id, orgId: user.orgId } }) : null;
    if (id && !existing) throw new NotFoundException('Approval chain not found');
    if (existing?.isDefault && dto.isDefault === false) throw new BadRequestException('Make another chain the default instead');
    const first = !id && (await this.prisma.approvalChain.count({ where: { orgId: user.orgId } })) === 0;
    const isDefault = first || dto.isDefault === true || existing?.isDefault === true;
    const steps = dto.steps.map((s, i) => ({
      position: i + 1,
      kind: s.kind,
      role: s.kind === 'ROLE' ? s.role ?? null : null,
      userId: s.kind === 'USER' ? s.userId ?? null : null,
      autoApprove: i > 0 && s.autoApprove === true,
    }));
    try {
      const saved = await this.prisma.$transaction(async (tx) => {
        // One save per org at a time, so two concurrent "make default" saves can't both win.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'approval-chains:' + user.orgId}))`;
        if (isDefault) await tx.approvalChain.updateMany({ where: { orgId: user.orgId, isDefault: true, ...(id ? { NOT: { id } } : {}) }, data: { isDefault: false } });
        if (id) {
          await tx.approvalChainStep.deleteMany({ where: { chainId: id } });
          return tx.approvalChain.update({ where: { id }, data: { name: dto.name.trim(), isDefault, steps: { create: steps } } });
        }
        return tx.approvalChain.create({ data: { orgId: user.orgId, name: dto.name.trim(), isDefault, steps: { create: steps } } });
      });
      await this.audit.log(user, {
        action: id ? 'leave.chain_updated' : 'leave.chain_created',
        resource: `Approval chain ${saved.name}`,
        details: steps.map((s) => s.kind === 'ROLE' ? s.role : s.kind).join(' → '),
        ipAddress: ip,
      });
      return saved;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('A chain with this name already exists');
      throw err;
    }
  }

  async remove(id: string, user: JwtPayload, ip: string) {
    const row = await this.prisma.approvalChain.findFirst({ where: { id, orgId: user.orgId } });
    if (!row) throw new NotFoundException('Approval chain not found');
    if (row.isDefault) throw new BadRequestException("The default chain can't be deleted. Make another chain the default first.");
    // Its employees fall back to the default chain (onDelete: SetNull).
    await this.prisma.approvalChain.delete({ where: { id } });
    await this.audit.log(user, { action: 'leave.chain_deleted', resource: `Approval chain ${row.name}`, ipAddress: ip });
    return { success: true };
  }

  async assign(chainId: string | null, employeeIds: string[], user: JwtPayload, ip: string) {
    if (chainId && !(await this.prisma.approvalChain.count({ where: { id: chainId, orgId: user.orgId } }))) throw new NotFoundException('Approval chain not found');
    const { count } = await this.prisma.employee.updateMany({ where: { id: { in: employeeIds }, orgId: user.orgId }, data: { approvalChainId: chainId } });
    await this.audit.log(user, { action: 'leave.chain_assigned', resource: 'Approval chains', details: `${count} employee(s) → ${chainId ?? 'default'}`, ipAddress: ip });
    return { updated: count };
  }

  /** The steps a new request from this employee follows, or null for the plain manager/HR rule. */
  async stepsFor(employeeId: string, orgId: string, db: Prisma.TransactionClient | PrismaService = this.prisma) {
    const emp = await db.employee.findFirst({
      where: { id: employeeId, orgId },
      select: { approvalChain: { select: { steps: { orderBy: { position: 'asc' } } } } },
    });
    if (emp?.approvalChain) return emp.approvalChain.steps;
    const fallback = await db.approvalChain.findFirst({ where: { orgId, isDefault: true }, select: { steps: { orderBy: { position: 'asc' } } } });
    return fallback?.steps ?? null;
  }
}
