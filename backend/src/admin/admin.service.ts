import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { paging } from '../common/utils/paging';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OWNER_PROTECTED, isOwnerAccount, refuseOwnerEmail } from '../auth/owner-account';
import { SessionStateService } from '../auth/session-state.service';
import { EventsGateway } from '../events/events.gateway';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { ListUsersDto } from './dto/list-users.dto';
import type { UpdateRoleDto } from './dto/update-role.dto';
import type { CreateWorkflowDto } from './dto/create-workflow.dto';
import type { ToggleActiveDto } from './dto/toggle-active.dto';
import { managerOnReturn, reassignReports, reassignmentAudit, type Departing, type Reassignment } from '../employees/reassign-reports';
import { closeOpenRequests, closedRequestsDetails } from '../employees/close-open-requests';
import { fullName } from '../employees/manager-check';
import { clearDepartmentHeads } from '../employees/department-heads';
import { lastDayOnDeactivation, reactivationClearsExit } from '../employees/leaving.logic';
import { todayIn } from '../leave/leave-dates';
import { seatWarning } from '../employees/seat-warning';
import { SeatLimitService } from '../plan/seat-limit.service';
import type { SeatState } from '../plan/seat-limits.logic';

type Leaver = Departing & { exitReason: string | null; endDate: Date | null };
type ActiveChange = { moved: Reassignment | null; seats: SeatState | null; clearedExit: string };

/** Every word must appear in the name or email, so "Asha Rao" finds the person although names are two columns. */
function matchesWords(search = ''): Prisma.UserWhereInput[] {
  return search.split(/\s+/).filter(Boolean).map((word) => {
    const contains = { contains: word, mode: 'insensitive' } as const;
    return { OR: [{ email: contains }, { employee: { firstName: contains } }, { employee: { lastName: contains } }] };
  });
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sessions: SessionStateService,
    private readonly events: EventsGateway,
    private readonly seats: SeatLimitService,
  ) {}

  /** Every method here is limited to the caller's own company, for super admins too: they manage companies, not other companies' people. */
  async getOrgUsers(user: JwtPayload, query: ListUsersDto) {
    const { page, pageSize, window } = paging(query);
    const where: Prisma.UserWhereInput = {
      orgId: user.orgId,
      ...(query.role && { role: query.role }),
      AND: matchesWords(query.search),
    };
    const [users, total, userCount] = await Promise.all([
      this.prisma.user.findMany({
        where,
        include: {
          employee: {
            select: {
              id: true, firstName: true, lastName: true, avatarUrl: true, title: true, managerId: true,
              department: { select: { name: true } },
              // So the list can ask where someone's reports go before switching them off.
              _count: { select: { reports: { where: { isActive: true } } } },
            },
          },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        ...window,
      }),
      this.prisma.user.count({ where }),
      this.prisma.user.count({ where: { orgId: user.orgId } }),
    ]);

    const items = users.map((u) => ({
      id: u.id,
      email: u.email,
      role: u.role,
      isActive: u.isActive,
      isOwner: isOwnerAccount(u),
      createdAt: u.createdAt.toISOString(),
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      name: u.employee
        ? `${u.employee.firstName} ${u.employee.lastName}`
        : u.email.split('@')[0],
      avatarUrl: u.employee?.avatarUrl ?? null,
      department: u.employee?.department?.name ?? '—',
      title: u.employee?.title ?? '—',
      employeeId: u.employee?.id ?? null,
      managerId: u.employee?.managerId ?? null,
      activeReports: u.employee?._count.reports ?? 0,
    }));
    return { items, total, page, pageSize, userCount };
  }

  async updateUserRole(dto: UpdateRoleDto, user: JwtPayload, ipAddress: string) {
    const target = await this.prisma.user.findUnique({
      where: { id: dto.userId },
      select: { orgId: true, role: true, email: true },
    });

    if (target?.orgId !== user.orgId) {
      throw new NotFoundException('User not found');
    }

    const isRequesterSuperAdmin = user.role === 'SUPER_ADMIN';

    if (isOwnerAccount(target)) throw new ForbiddenException(OWNER_PROTECTED);
    const isTargetSuperAdmin = target.role === 'SUPER_ADMIN';
    const isPromotingToSuperAdmin = dto.role === 'SUPER_ADMIN';

    if (!isRequesterSuperAdmin && (isTargetSuperAdmin || isPromotingToSuperAdmin)) {
      throw new ForbiddenException('Only platform super admins can manage SUPER_ADMIN role');
    }
    if (isPromotingToSuperAdmin) refuseOwnerEmail(target.email);

    if (user.sub === dto.userId && user.role === 'SUPER_ADMIN' && dto.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Super admins cannot remove their own SUPER_ADMIN access');
    }
    // The only HR admin of a company could lock everyone out of it.
    if (user.sub === dto.userId && dto.role !== target.role) throw new ForbiddenException('You cannot change your own role');

    await this.prisma.user.update({
      where: { id: dto.userId },
      data: { role: dto.role },
    });
    this.sessions.invalidate(dto.userId);
    this.events.emitToUser(dto.userId, 'session:changed', {});

    await this.audit.log(user, {
      action: 'user.role_changed',
      resource: `User ${dto.userId}`,
      details: `Role changed from ${target.role} to ${dto.role}`,
      ipAddress,
    });
  }

  /**
   * Sets an account to the wanted state; when it already is, nothing happens.
   * Deactivating someone who manages people also moves their active reports, in the same transaction: to
   * `reassignTo`, to nobody with null, or by the default rule in reassignReports() when it is left out.
   */
  async toggleUserActive(userId: string, user: JwtPayload, ipAddress: string, dto: ToggleActiveDto) {
    const { isActive } = dto;
    const change = await this.prisma.$transaction(async (tx) => {
      // Locks the account, so of two admins switching it at once the second sees what the first did.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} AND "orgId" = ${user.orgId} FOR UPDATE`;
      const target = await tx.user.findUnique({
        where: { id: userId },
        select: {
          orgId: true, isActive: true, role: true, email: true,
          employee: { select: { id: true, exitReason: true, endDate: true, firstName: true, lastName: true, managerId: true } },
        },
      });

      if (target?.orgId !== user.orgId) throw new NotFoundException('User not found');
      if (user.role !== 'SUPER_ADMIN' && target.role === 'SUPER_ADMIN') {
        throw new ForbiddenException('Only a platform super admin can activate or deactivate a super admin');
      }
      if (!isActive && isOwnerAccount(target)) throw new ForbiddenException(OWNER_PROTECTED);
      if (!isActive && userId === user.sub) throw new BadRequestException('You cannot deactivate your own account');
      if (target.isActive === isActive) return null;

      const { employee } = target;
      return isActive ? this.switchOn(tx, userId, employee, user.orgId) : this.switchOff(tx, userId, employee, user, dto.reassignTo);
    });
    if (!change) return { isActive, reassigned: 0, newManagerId: null, seatWarning: null };

    const { moved, seats, clearedExit } = change;
    this.sessions.invalidate(userId);
    if (moved) await this.audit.log(user, reassignmentAudit(moved, ipAddress));
    await this.audit.log(user, {
      action: isActive ? 'user.activated' : 'user.deactivated',
      resource: `User ${userId}`,
      details: `User ${isActive ? 'activated' : 'deactivated'}${clearedExit}`,
      ipAddress,
    });
    return {
      isActive,
      reassigned: moved?.reports.length ?? 0,
      newManagerId: moved ? (moved.manager?.id ?? null) : null,
      seatWarning: seats ? seatWarning(seats) : null,
    };
  }

  private async switchOn(tx: Prisma.TransactionClient, userId: string, employee: Leaver | null, orgId: string): Promise<ActiveChange> {
    // Switching someone back on takes a seat again; only employees count towards the plan.
    const seats = employee ? await this.seats.assertCanAdd(orgId, 1, tx) : null;
    await tx.user.update({ where: { id: userId }, data: { isActive: true } });
    if (!employee) return { moved: null, seats, clearedExit: '' };
    // They are back, so any exit on record no longer applies; the nightly job would otherwise switch them off again.
    const cancelsExit = reactivationClearsExit(employee);
    await tx.employee.update({ where: { id: employee.id }, data: { isActive: true, ...(cancelsExit && { exitReason: null, endDate: null }) } });
    if (cancelsExit) await tx.exitChecklist.deleteMany({ where: { employeeId: employee.id } });
    const clearedExit = cancelsExit
      ? `; cleared exit (last day ${employee.endDate?.toISOString().slice(0, 10) ?? 'none'}, reason: ${employee.exitReason ?? 'none'})`
      : '';
    // A manager who left while they were away can't approve anything for them.
    const back = await managerOnReturn(tx, orgId, employee);
    const newManager = back ? `; reports to ${fullName(back.manager)} because their manager left` : '';
    return { moved: null, seats, clearedExit: clearedExit + newManager };
  }

  private async switchOff(tx: Prisma.TransactionClient, userId: string, employee: Leaver | null, actor: JwtPayload, reassignTo?: string | null): Promise<ActiveChange> {
    const orgId = actor.orgId;
    const closed = employee ? await closeOpenRequests(tx, orgId, [employee.id], actor.sub) : { leave: 0, claims: 0 };
    const moved = employee ? await reassignReports(tx, orgId, employee, reassignTo) : null;
    // The new token version keeps sessions from before ended if they are switched back on.
    await tx.user.update({ where: { id: userId }, data: { isActive: false, tokenVersion: { increment: 1 } } });
    if (employee) {
      await clearDepartmentHeads(tx, orgId, [employee.id]);
      const { timezone } = await tx.organization.findUniqueOrThrow({ where: { id: orgId }, select: { timezone: true } });
      await tx.employee.update({ where: { id: employee.id }, data: { isActive: false, ...lastDayOnDeactivation(employee.endDate, todayIn(timezone)) } });
    }
    const closedText = closedRequestsDetails(closed);
    return { moved, seats: null, clearedExit: closedText ? `; ${closedText}` : '' };
  }

  getWorkflows(user: JwtPayload) {
    return this.prisma.workflow.findMany({ where: { orgId: user.orgId }, orderBy: { createdAt: 'desc' } });
  }

  async createWorkflow(dto: CreateWorkflowDto, user: JwtPayload) {
    return this.prisma.workflow.create({
      data: {
        orgId: user.orgId,
        name: dto.name,
        description: dto.description,
        trigger: dto.trigger,
      },
    });
  }

  async toggleWorkflow(workflowId: string, user: JwtPayload) {
    const wf = await this.prisma.workflow.findFirst({
      where: { id: workflowId, orgId: user.orgId },
      select: { isEnabled: true },
    });

    if (!wf) throw new NotFoundException('Workflow not found');

    await this.prisma.workflow.update({
      where: { id: workflowId },
      data: { isEnabled: !wf.isEnabled },
    });
  }

  async getSecuritySettings({ orgId }: JwtPayload) {
    const [org, userCount, activeCount, recentLogins] = await Promise.all([
      this.prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { id: true, name: true, plan: true } }),
      this.prisma.user.count({ where: { orgId } }),
      this.prisma.user.count({ where: { orgId, isActive: true } }),
      this.prisma.user.findMany({
        where: { orgId, lastLoginAt: { not: null } },
        orderBy: { lastLoginAt: 'desc' },
        take: 5,
        select: { email: true, role: true, lastLoginAt: true },
      }),
    ]);

    return {
      org,
      userCount,
      activeCount,
      recentLogins: recentLogins.map((u) => ({ ...u, lastLoginAt: u.lastLoginAt?.toISOString() ?? null })),
    };
  }
}
