import { ConflictException, Injectable } from '@nestjs/common';
import type { LeaveApproval, LeaveRequest, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PlanService } from '../plan/plan.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { ApprovalChainsService } from './approval-chains.service';
import { DelegationService, type Handover } from './delegation.service';
import { decidableWhere } from './leave-list.logic';
import { lockLeaveOf } from './leave-attendance.service';
import { advance, currentLevel, type ApproverMap, type Level } from './approval-routing.logic';
import { describeRouting, levelLabel } from './leave-approval-view';
import { accessDecision, type AccessReason } from './approval-access.logic';

type Person = { id: string; role: UserRole; email: string; name: string; isActive: boolean; employeeId: string | null };

/** The people involved in one or more requests, loaded once per call. */
export type OrgPeople = {
  byId: Map<string, Person>;
  userOfEmployee: Map<string, string>;
  admins: string[];
  handovers: Handover[];
  /** Holds every admin of the company (approversOf), not only the people named in some requests. */
  complete: boolean;
};

export type RoutedRequest = Pick<LeaveRequest, 'id' | 'employeeId' | 'status'> & {
  employee: { managerId: string | null; isActive?: boolean };
  approvals: LeaveApproval[];
};

type RoutedPeople = Pick<RoutedRequest, 'employeeId' | 'employee'> & { approvals: Pick<Level, 'kind' | 'role' | 'userId'>[] };

const unique = <T>(ids: (T | null | undefined)[]) => [...new Set(ids.filter((id): id is T => id != null))];
const isAdminRole = (role: UserRole) => role === 'HR_ADMIN' || role === 'SUPER_ADMIN';

@Injectable()
export class LeaveApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlanService,
    private readonly chains: ApprovalChainsService,
    private readonly delegations: DelegationService,
  ) {}

  /** Handovers in force today that make `user` a stand-in. */
  handoversTo(user: JwtPayload) {
    return this.delegations.active(user.orgId, user.sub);
  }

  /** Filters for the pending requests a non-admin may decide; see decidableWhere(). */
  async decidableBy(user: JwtPayload, handovers: Handover[]) {
    const { byId } = await this.load(user.orgId, { id: { in: [user.sub, ...handovers.flatMap((h) => [h.fromUserId, h.createdBy])] } }, handovers);
    return decidableWhere(user.sub, byId, handovers);
  }

  /** The people approversOf() would load for these requests, so the list's "can decide" matches what approving allows. */
  async peopleIn(user: JwtPayload, requests: RoutedRequest[]) {
    const handovers = await this.delegations.active(user.orgId);
    const ids = [user.sub, ...handovers.flatMap((h) => [h.fromUserId, h.toUserId]), ...requests.flatMap((r) => r.approvals.flatMap((a) => [a.userId, a.decidedBy, a.onBehalfOf]))];
    const employeeIds = requests.flatMap((r) => [r.employeeId, r.employee.managerId]);
    const roles: (UserRole | null)[] = ['HR_ADMIN', 'SUPER_ADMIN', ...requests.flatMap((r) => r.approvals.map((l) => (l.kind === 'ROLE' ? l.role : null)))];
    const people = await this.load(user.orgId, {
      OR: [{ id: { in: unique(ids) } }, { employee: { id: { in: unique(employeeIds) } } }, { role: { in: unique(roles) } }],
    }, handovers);
    return { ...people, complete: true };
  }

  /** Everyone who could approve one request at any of its levels, plus `viewerId`. */
  async approversOf(orgId: string, req: RoutedPeople, viewerId?: string) {
    const handovers = await this.delegations.active(orgId);
    const ids = [viewerId, ...req.approvals.map((l) => l.userId), ...handovers.flatMap((h) => [h.fromUserId, h.toUserId])];
    const roles: (UserRole | null)[] = ['HR_ADMIN', 'SUPER_ADMIN', ...req.approvals.map((l) => (l.kind === 'ROLE' ? l.role : null))];
    const people = await this.load(orgId, {
      OR: [{ id: { in: unique(ids) } }, { employee: { id: { in: unique([req.employeeId, req.employee.managerId]) } } }, { role: { in: unique(roles) } }],
    }, handovers);
    return { ...people, complete: true };
  }

  private async load(orgId: string, who: Prisma.UserWhereInput, handovers: Handover[]): Promise<OrgPeople> {
    const users = await this.prisma.user.findMany({
      where: { orgId, ...who },
      select: { id: true, role: true, email: true, isActive: true, employee: { select: { id: true, firstName: true, lastName: true, isActive: true } } },
    });
    const byId = new Map<string, Person>();
    const userOfEmployee = new Map<string, string>();
    for (const u of users) {
      const active = u.isActive && (u.employee?.isActive ?? true);
      byId.set(u.id, { id: u.id, role: u.role, email: u.email, isActive: active, employeeId: u.employee?.id ?? null, name: u.employee ? `${u.employee.firstName} ${u.employee.lastName}` : u.email });
      if (u.employee) userOfEmployee.set(u.employee.id, u.id);
    }
    const admins = [...byId.values()].filter((p) => p.isActive && isAdminRole(p.role)).map((p) => p.id);
    return { byId, userOfEmployee, admins, handovers, complete: false };
  }

  /** Who the level names (base) and who may decide it including stand-ins (all). */
  private resolve(l: Pick<Level, 'kind' | 'role' | 'userId'>, req: Pick<RoutedRequest, 'employeeId' | 'employee'>, p: OrgPeople) {
    const requester = p.userOfEmployee.get(req.employeeId) ?? null;
    // Being someone's manager in the org chart isn't enough: the person must also hold an approving role.
    const active = (id: string | null | undefined) => {
      const u = id ? p.byId.get(id) : undefined;
      return u?.isActive && u.role !== 'EMPLOYEE' ? [u.id] : [];
    };
    let base: string[];
    if (l.kind === 'MANAGER') base = active(req.employee.managerId ? p.userOfEmployee.get(req.employee.managerId) : null);
    else if (l.kind === 'USER') base = active(l.userId);
    else base = [...p.byId.values()].filter((u) => u.isActive && u.role === l.role).map((u) => u.id);
    base = base.filter((id) => id !== requester);
    return { base, all: this.withStandIns(base, p, requester) };
  }

  /** Stand-ins who have since lost their approving role or left are ignored, like the approvers themselves. */
  private withStandIns(base: string[], p: OrgPeople, requester: string | null) {
    return DelegationService.withStandIns(base, p.handovers, requester).filter((id) => {
      if (base.includes(id)) return true;
      const u = p.byId.get(id);
      return !!u?.isActive && u.role !== 'EMPLOYEE';
    });
  }

  /** The plain rule when a request has no chain: its manager, or any HR/super admin. */
  private legacy(req: Pick<RoutedRequest, 'employeeId' | 'employee'>, p: OrgPeople) {
    const requester = p.userOfEmployee.get(req.employeeId) ?? null;
    const manager = this.resolve({ kind: 'MANAGER', role: null, userId: null }, req, p).base;
    const base = [...new Set([...manager, ...p.admins])].filter((id) => id !== requester);
    return { base, all: this.withStandIns(base, p, requester) };
  }

  private map(levels: Level[], req: Pick<RoutedRequest, 'employeeId' | 'employee'>, p: OrgPeople): ApproverMap {
    return new Map(levels.map((l) => [l.level, this.resolve(l, req, p).all]));
  }

  private decision(req: RoutedRequest, user: JwtPayload, p: OrgPeople) {
    const requester = p.userOfEmployee.get(req.employeeId) ?? null;
    const cur = req.status === 'PENDING' ? currentLevel(req.approvals) : null;
    const current = cur ? { kind: cur.kind, ...this.resolve(cur, req, p) } : null;
    const legacy = req.approvals.length ? null : this.legacy(req, p);
    const result = accessDecision({
      userId: user.sub,
      isAdmin: isAdminRole(user.role) && !!p.byId.get(user.sub)?.isActive,
      requesterUserId: requester,
      requesterActive: req.employee.isActive !== false && (requester ? p.byId.get(requester)?.isActive !== false : true),
      current,
      chained: req.approvals.length > 0,
      legacy: legacy?.all ?? [],
      admins: p.admins,
      priorDeciders: unique(req.approvals.filter((l) => l.status === 'APPROVED' && !l.auto).map((l) => l.decidedBy)),
      complete: p.complete,
    });
    return { ...result, cur, who: current ?? legacy };
  }

  /** Whether `user` may decide this request now, and whose approval they stand in for. Keep decidableWhere() in step with this. */
  access(req: RoutedRequest, user: JwtPayload, p: OrgPeople) {
    const none = { canDecide: false, level: null as number | null, coveringFor: null as string | null };
    if (req.status !== 'PENDING') return none;
    const d = this.decision(req, user, p);
    const level = d.cur?.level ?? null;
    if (!d.canDecide) return { ...none, level };
    const coveringFor = d.who && !d.who.base.includes(user.sub) && d.who.all.includes(user.sub)
      ? DelegationService.coveringFor(user.sub, d.who.base, p.handovers)
      : null;
    return { canDecide: true, level, coveringFor };
  }

  /** Why `user` can't decide this request, for the 403 message. */
  refusal(req: RoutedRequest, user: JwtPayload, p: OrgPeople) {
    const d = this.decision(req, user, p);
    const messages: Record<AccessReason, string> = {
      inactive: 'This employee is no longer active. HR can cancel the request instead.',
      own: 'You cannot approve or reject your own leave request',
      'decided-earlier': 'You already approved an earlier level of this request. Another approver decides this one.',
      named: `This level is decided by ${d.cur ? levelLabel(d.cur, p) : 'the named approver'} or their stand-in`,
      'not-approver': req.approvals.length ? 'This request is waiting on another approver' : "Only this employee's manager or HR can decide this request",
    };
    return messages[d.reason ?? 'not-approver'];
  }

  private emails(ids: string[], p: OrgPeople) {
    return ids.map((id) => p.byId.get(id)?.email).filter((e): e is string => !!e);
  }

  /**
   * Who is asked first when there is no chain: the manager, otherwise HR, otherwise a super admin.
   * Fewer people than may decide, so HR isn't mailed about everyone else's team.
   */
  private firstAsked(req: Pick<RoutedRequest, 'employeeId' | 'employee'>, p: OrgPeople) {
    const requester = p.userOfEmployee.get(req.employeeId) ?? null;
    const manager = this.resolve({ kind: 'MANAGER', role: null, userId: null }, req, p).base;
    const admins = p.admins.filter((id) => id !== requester);
    const hr = admins.filter((id) => p.byId.get(id)?.role === 'HR_ADMIN');
    const base = [manager, hr, admins].find((ids) => ids.length) ?? [];
    return { base, all: this.withStandIns(base, p, requester) };
  }

  /** Who should hear that a request is waiting: the current level's deciders, or HR when only HR can decide. */
  waitingOn(req: RoutedRequest, p: OrgPeople) {
    const cur = currentLevel(req.approvals);
    if (!cur) return this.emails(req.approvals.length ? p.admins : this.firstAsked(req, p).all, p);
    // Whoever approved an earlier level doesn't decide this one while someone else can.
    const decided = new Set(req.approvals.map((l) => l.decidedBy));
    const fresh = this.resolve(cur, req, p).all.filter((id) => !decided.has(id));
    const requester = p.userOfEmployee.get(req.employeeId);
    const ids = fresh.length ? fresh : p.admins.filter((id) => !decided.has(id) && id !== requester);
    return this.emails(ids, p);
  }

  /** The emails of a person's manager, or of HR when no manager can approve; with their stand-ins unless told otherwise. */
  async managerOrHr(orgId: string, employeeId: string, managerId: string | null, standIns = true) {
    const req = { employeeId, employee: { managerId } };
    const p = await this.approversOf(orgId, { ...req, approvals: [] });
    const { base, all } = this.firstAsked(req, p);
    return this.emails(standIns ? all : base, p);
  }

  /** Whether anyone but the requester could decide a new request. An admin can decide at any level of a chain. */
  async someoneElseDecides(orgId: string, employeeId: string, chain: Awaited<ReturnType<LeaveApprovalsService['prepare']>>) {
    const { managerId } = chain ?? await this.prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { managerId: true } });
    const req = { employeeId, employee: { managerId } };
    if (!chain) return this.legacy(req, await this.approversOf(orgId, { ...req, approvals: [] })).all.length > 0;
    const requester = chain.people.userOfEmployee.get(employeeId);
    return chain.people.admins.some((id) => id !== requester) || chain.steps.some((s) => this.resolve(s, req, chain.people).all.length > 0);
  }

  /** A chain to copy onto a new request from this employee, or null for the plain rule (or below PRO). */
  async prepare(employeeId: string, orgId: string) {
    if (!(await this.plans.hasPlan(orgId, 'PRO'))) return null;
    const steps = await this.chains.stepsFor(employeeId, orgId);
    if (!steps?.length) return null;
    const emp = await this.prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { managerId: true } });
    return { steps, managerId: emp.managerId, people: await this.approversOf(orgId, { employeeId, employee: emp, approvals: steps }) };
  }

  async start(tx: Prisma.TransactionClient, requestId: string, employeeId: string, prep: NonNullable<Awaited<ReturnType<LeaveApprovalsService['prepare']>>>) {
    const levels: Level[] = prep.steps.map((s) => ({ level: s.position, kind: s.kind, role: s.role, userId: s.userId, autoApprove: s.autoApprove, status: 'WAITING' }));
    const req = { employeeId, employee: { managerId: prep.managerId } };
    const { changes } = advance(levels, this.map(levels, req, prep.people), null);
    const statusOf = new Map(changes.map((c) => [c.level, c.status]));
    await tx.leaveApproval.createMany({
      data: levels.map((l) => ({ leaveRequestId: requestId, level: l.level, kind: l.kind, role: l.role, userId: l.userId, autoApprove: l.autoApprove, status: statusOf.get(l.level) ?? l.status })),
    });
  }

  /**
   * Records `user`'s decision and moves the request along its chain. The caller has already checked access().
   * Returns the request when the decision was final (approved by the last level, or rejected), otherwise null.
   * `onFinal` updates attendance in the same transaction.
   */
  async decide(
    req: RoutedRequest, user: JwtPayload, status: 'APPROVED' | 'REJECTED', note: string | null, p: OrgPeople, coveringFor: string | null,
    onFinal: (tx: Prisma.TransactionClient, request: LeaveRequest) => Promise<void>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await lockLeaveOf(tx, req.employeeId);
      // Locks the request so a cancel or a second decider can't interleave with this one.
      const open = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM leave_requests WHERE id = ${req.id} AND status = 'PENDING' FOR UPDATE`;
      if (!open.length) throw new ConflictException('This request was already decided or cancelled');
      const now = new Date();
      const cur = currentLevel(req.approvals);
      let final = true;
      if (cur) {
        const { count } = await tx.leaveApproval.updateMany({
          where: { leaveRequestId: req.id, level: cur.level, status: 'PENDING' },
          data: { status, decidedBy: user.sub, onBehalfOf: coveringFor, decidedAt: now, note },
        });
        if (count === 0) throw new ConflictException('This request moved on in the meantime. Refresh and try again.');
        if (status === 'APPROVED') {
          const levels = req.approvals.map((l) => (l.level === cur.level ? { ...l, status: 'APPROVED' as const } : l));
          const requester = p.userOfEmployee.get(req.employeeId);
          const next = advance(levels, this.map(levels, req, p), user.sub, p.admins.filter((id) => id !== requester));
          for (const c of next.changes) {
            await tx.leaveApproval.update({
              where: { leaveRequestId_level: { leaveRequestId: req.id, level: c.level } },
              data: { status: c.status, ...(c.auto && { auto: true, decidedAt: now }) },
            });
          }
          final = next.done;
        }
      } else if (coveringFor) {
        // A stand-in decided a request without a chain: keep a trail of whose approval they used.
        await tx.leaveApproval.create({
          data: { leaveRequestId: req.id, level: 1, kind: 'MANAGER', status, decidedBy: user.sub, onBehalfOf: coveringFor, decidedAt: now, note },
        });
      }
      if (!final) return null;
      const { count } = await tx.leaveRequest.updateMany({
        where: { id: req.id, status: 'PENDING' },
        data: { status, approvedBy: user.sub, approvedAt: now, decisionNote: note },
      });
      if (count === 0) throw new ConflictException('This request was already decided');
      const decided = await tx.leaveRequest.findUniqueOrThrow({ where: { id: req.id } });
      await onFinal(tx, decided);
      return decided;
    }, { maxWait: 10_000, timeout: 20_000 });
  }

  describe(req: RoutedRequest, user: JwtPayload, p: OrgPeople) {
    return describeRouting(req, this.access(req, user, p), p);
  }
}
