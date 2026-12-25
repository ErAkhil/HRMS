import { Injectable, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { LeaveRequest, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { ApplyLeaveDto, PreviewLeaveDto } from './dto/apply-leave.dto';
import { LeaveSettingsService } from './leave-settings.service';
import { LeaveBalanceService } from './leave-balance.service';
import { LeaveRulesService } from './leave-rules.service';
import { LeaveAttendanceService, lockLeaveOf } from './leave-attendance.service';
import { LeaveNotifier } from './leave-notifier.service';
import { LeaveApprovalsService } from './leave-approvals.service';
import type { Handover } from './delegation.service';
import type { LeaveRequestsQueryDto } from './dto/leave-requests-query.dto';
import { paging } from '../common/utils/paging';
import { listFilters } from './leave-list.logic';
import { approvableBy } from './leave-scope';
import { todayIn, toDate, toKey } from './leave-dates';
import { blocksWorkedDays, workedDayMessage } from './leave-guards.logic';

const serialize = <T extends LeaveRequest>(r: T) => ({
  ...r,
  days: Number(r.days),
  startDate: toKey(r.startDate),
  endDate: toKey(r.endDate),
  approvedAt: r.approvedAt?.toISOString() ?? null,
  cancelledAt: r.cancelledAt?.toISOString() ?? null,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

const isAdmin = (user: JwtPayload) => user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN';

@Injectable()
export class LeaveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: LeaveSettingsService,
    private readonly balances: LeaveBalanceService,
    private readonly rules: LeaveRulesService,
    private readonly attendance: LeaveAttendanceService,
    private readonly notify: LeaveNotifier,
    private readonly approvals: LeaveApprovalsService,
  ) {}

  async getMyBalances(user: JwtPayload, year?: number) {
    if (!user.employeeId) return [];
    const ctx = await this.settings.context(user.orgId);
    return this.balances.forEmployee(user.employeeId, user.orgId, year ?? Number(todayIn(ctx.timezone).slice(0, 4)), { ctx });
  }

  async getRequests(user: JwtPayload, query: LeaveRequestsQueryDto = {}) {
    const handovers = isAdmin(user) ? [] : await this.approvals.handoversTo(user);
    const reach = await this.reach(user, query.scope, handovers);
    // The company's time zone decides what "ended" means; only the open/history split needs it.
    const today = query.view ? todayIn((await this.settings.context(user.orgId)).timezone) : '';
    const where: Prisma.LeaveRequestWhereInput = { AND: [reach, ...listFilters(query, today)] };
    const { window, ...position } = paging(query);

    const [rows, total, pending] = await Promise.all([
      this.prisma.leaveRequest.findMany({
        where,
        include: {
          employee: { select: { firstName: true, lastName: true, avatarUrl: true, managerId: true, isActive: true, department: { select: { name: true } } } },
          approvals: true,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...window,
      }),
      this.prisma.leaveRequest.count({ where }),
      this.prisma.leaveRequest.count({ where: { AND: [reach, { status: 'PENDING' }] } }),
    ]);
    const people = await this.approvals.peopleIn(user, rows);
    const items = rows.map(({ approvals, ...r }) => ({ ...serialize(r), approval: this.approvals.describe({ ...r, approvals }, user, people) }));
    // `pending` counts everything waiting in this scope, whatever the filters and page.
    return { items, total, ...position, pending };
  }

  /** Whose requests the caller sees in each scope. */
  private async reach(user: JwtPayload, scope: LeaveRequestsQueryDto['scope'], handovers: Handover[]): Promise<Prisma.LeaveRequestWhereInput> {
    const mine: Prisma.LeaveRequestWhereInput = { employeeId: user.employeeId ?? '__none__', employee: { orgId: user.orgId } };
    if (scope === 'mine') return mine;
    const team = approvableBy(user);
    // The company stays outside the OR: inside it, PostgreSQL reads every company's requests to find these.
    if (scope !== 'approvals') return team ? { employee: { orgId: user.orgId }, OR: [team, mine] } : mine;
    return {
      employee: { orgId: user.orgId },
      // Someone who has left can't take leave: their open requests drop out of the queue.
      NOT: { status: 'PENDING', employee: { isActive: false } },
      ...(user.employeeId && { employeeId: { not: user.employeeId } }),
      OR: [
        ...(team ? [team] : []),
        { approvals: { some: { decidedBy: user.sub } } },
        // Chains and handovers can make anyone an approver. Admins already reach the whole company.
        ...(isAdmin(user) ? [] : await this.approvals.decidableBy(user, handovers)),
      ],
    };
  }

  async preview(dto: PreviewLeaveDto, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');
    const ctx = await this.settings.context(user.orgId);
    const result = await this.rules.evaluate(dto, user.employeeId, user.orgId, ctx);
    const { requiresApproval } = result.policy;
    const noApprover = requiresApproval && !(await this.approvals.someoneElseDecides(
      user.orgId, user.employeeId, await this.approvals.prepare(user.employeeId, user.orgId),
    ));
    return { days: result.days, remainingAfter: result.remainingAfter, requiresApproval, noApprover };
  }

  async applyLeave(dto: ApplyLeaveDto, user: JwtPayload) {
    const employeeId = user.employeeId;
    if (!employeeId) throw new BadRequestException('No employee profile');
    const ctx = await this.settings.context(user.orgId);
    const chain = await this.approvals.prepare(employeeId, user.orgId);

    const request = await this.prisma.$transaction(async (tx) => {
      // Serialises bookings per employee so two quick submits can't both pass the overlap and balance checks.
      await lockLeaveOf(tx, employeeId);
      const ok = await this.rules.evaluate(dto, employeeId, user.orgId, ctx, tx);
      const auto = !ok.policy.requiresApproval;
      const created = await tx.leaveRequest.create({
        data: {
          employeeId,
          leaveType: dto.leaveType,
          startDate: toDate(ok.start),
          endDate: toDate(ok.end),
          days: ok.days,
          halfDay: ok.halfDay,
          halfDayPeriod: ok.halfDayPeriod,
          reason: dto.reason.trim(),
          ...(auto && { status: 'APPROVED' as const, approvedAt: new Date(), decisionNote: 'Approved automatically' }),
        },
      });
      if (chain && !auto) await this.approvals.start(tx, created.id, employeeId, chain);
      if (auto) await this.attendance.markOnLeave(tx, { ...created, orgId: user.orgId });
      return created;
    }, { maxWait: 10_000, timeout: 20_000 });

    if (request.status === 'PENDING') void this.notifyWaiting(request.id, user.orgId);
    const noApprover = request.status === 'PENDING' && !(await this.approvals.someoneElseDecides(user.orgId, employeeId, chain));
    return { ...serialize(request), noApprover };
  }

  private async deciderName(user: JwtPayload) {
    if (!user.employeeId) return user.email;
    const e = await this.prisma.employee.findUnique({ where: { id: user.employeeId }, select: { firstName: true, lastName: true } });
    return e ? `${e.firstName} ${e.lastName}` : user.email;
  }

  private async routed(requestId: string, orgId: string) {
    return this.prisma.leaveRequest.findFirst({
      where: { id: requestId, employee: { orgId } },
      include: { employee: { select: { managerId: true, isActive: true } }, approvals: true },
    });
  }

  private async notifyWaiting(requestId: string, orgId: string) {
    const req = await this.routed(requestId, orgId);
    if (req) await this.notify.requested(req, this.approvals.waitingOn(req, await this.approvals.approversOf(orgId, req)));
  }

  // Every write below is conditional on the current state, so concurrent/double clicks can't decide twice.
  private async decide(requestId: string, user: JwtPayload, status: 'APPROVED' | 'REJECTED', note?: string) {
    const existing = await this.routed(requestId, user.orgId);
    if (!existing) throw new NotFoundException('Leave request not found');
    if (existing.status !== 'PENDING') throw new ConflictException(`Leave request is already ${existing.status.toLowerCase()}`);
    if (status === 'APPROVED' && !existing.employee.isActive) {
      throw new ConflictException("This employee is no longer active, so their leave can't be approved. HR can cancel the request instead.");
    }
    const people = await this.approvals.approversOf(user.orgId, existing, user.sub);
    const access = this.approvals.access(existing, user, people);
    if (!access.canDecide) throw new ForbiddenException(this.approvals.refusal(existing, user, people));
    if (status === 'APPROVED') await this.assertNotWorked(existing);

    const request = await this.approvals.decide(existing, user, status, note?.trim() || null, people, access.coveringFor, async (tx, decided) => {
      const leave = { ...decided, orgId: user.orgId };
      if (status === 'REJECTED') return this.attendance.releaseHeldDays(tx, leave);
      // Checked again under the lock: a clock-in may have landed since the check above.
      await this.assertNotWorked(decided, tx);
      return this.attendance.markOnLeave(tx, leave);
    });
    if (!request) {
      void this.notifyWaiting(requestId, user.orgId);
      return { ...serialize(await this.prisma.leaveRequest.findUniqueOrThrow({ where: { id: requestId } })), final: false };
    }
    void this.deciderName(user).then((name) => this.notify.decided(request, status, name));
    return { ...serialize(request), final: true };
  }

  private async assertNotWorked(r: Pick<LeaveRequest, 'employeeId' | 'leaveType' | 'halfDay' | 'startDate' | 'endDate'>, db?: Prisma.TransactionClient) {
    if (!blocksWorkedDays(r.leaveType, r.halfDay)) return;
    const worked = await this.rules.firstWorkedDay(r.employeeId, toKey(r.startDate), toKey(r.endDate), db);
    if (worked) throw new BadRequestException(workedDayMessage(worked, false));
  }

  approveLeave(requestId: string, user: JwtPayload, note?: string) {
    return this.decide(requestId, user, 'APPROVED', note);
  }

  rejectLeave(requestId: string, user: JwtPayload, note?: string) {
    return this.decide(requestId, user, 'REJECTED', note);
  }

  async cancelLeave(requestId: string, user: JwtPayload) {
    const request = await this.prisma.leaveRequest.findFirst({
      where: { id: requestId, employee: { orgId: user.orgId } },
      include: { employee: { select: { orgId: true, managerId: true } } },
    });
    const isOwner = !!request && request.employeeId === user.employeeId;
    if (!request || (!isOwner && !isAdmin(user))) throw new NotFoundException('Leave request not found');
    if (request.status !== 'PENDING' && request.status !== 'APPROVED') {
      throw new BadRequestException(`A ${request.status.toLowerCase()} request can't be cancelled`);
    }
    if (isOwner && !isAdmin(user) && request.status === 'APPROVED') {
      const ctx = await this.settings.context(user.orgId);
      if (toKey(request.startDate) <= todayIn(ctx.timezone)) {
        throw new BadRequestException('Approved leave that has already started can only be cancelled by HR');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await lockLeaveOf(tx, request.employeeId);
      const { count } = await tx.leaveRequest.updateMany({
        where: { id: requestId, status: request.status },
        data: { status: 'CANCELLED', cancelledBy: user.sub, cancelledAt: new Date() },
      });
      if (count === 0) throw new ConflictException('This request changed in the meantime. Refresh and try again.');
      const leave = { ...request, orgId: request.employee.orgId };
      if (request.status === 'PENDING') await this.attendance.releaseHeldDays(tx, leave);
      else await this.attendance.clearOnLeave(tx, leave);
    }, { maxWait: 10_000, timeout: 20_000 });

    if (request.status === 'APPROVED') {
      const approvers = isOwner ? await this.approvals.managerOrHr(user.orgId, request.employeeId, request.employee.managerId) : null;
      void this.deciderName(user).then((name) => this.notify.cancelled(request, approvers, name));
    }
    return { success: true };
  }

  async getSummary(user: JwtPayload) {
    const scope: Prisma.LeaveRequestWhereInput = isAdmin(user)
      ? { employee: { orgId: user.orgId } }
      : { employeeId: user.employeeId ?? '__none__' };
    const [pending, approved, rejected] = await Promise.all(
      (['PENDING', 'APPROVED', 'REJECTED'] as const).map((status) => this.prisma.leaveRequest.count({ where: { ...scope, status, ...(status === 'PENDING' && isAdmin(user) && { employee: { orgId: user.orgId, isActive: true } }) } })),
    );
    return { pendingCount: pending, approvedCount: approved, rejectedCount: rejected, totalCount: pending + approved + rejected };
  }
}
