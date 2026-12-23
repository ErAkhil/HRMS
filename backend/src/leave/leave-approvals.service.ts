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

type Person = { id: string; role: UserRole; email: string; name: string; isActive: boolean; employeeId: string | null };

/** The people involved in one or more requests, loaded once per call. */
export type OrgPeople = {
  byId: Map<string, Person>;
  userOfEmployee: Map<string, string>;
  admins: string[];
  handovers: Handover[];
};

export type RoutedRequest = Pick<LeaveRequest, 'id' | 'employeeId' | 'status'> & {
  employee: { managerId: string | null };
  approvals: LeaveApproval[];
};

type RoutedPeople = Pick<RoutedRequest, 'employeeId' | 'employee'> & { approvals: Pick<Level, 'kind' | 'role' | 'userId'>[] };

const unique = <T>(ids: (T | null | undefined)[]) => [...new Set(ids.filter((id): id is T => id != null))];
const isAdminRole = (role: UserRole) => role === 'HR_ADMIN' || role === 'SUPER_ADMIN';
const ROLE_LABEL: Record<UserRole, string> = { EMPLOYEE: 'Employee', MANAGER: 'A manager', HR_ADMIN: 'HR admin', SUPER_ADMIN: 'Super admin' };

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

  /**
   * The people needed to describe() these requests to `user`: everyone named in them, and those the user stands in for.
   * It doesn't hold every approver, so use approversOf() for decide() and waitingOn().
   */
  async peopleIn(user: JwtPayload, requests: RoutedRequest[], handovers: Handover[]) {
    const ids = [user.sub, ...handovers.map((h) => h.fromUserId), ...requests.flatMap((r) => r.approvals.flatMap((a) => [a.userId, a.decidedBy, a.onBehalfOf]))];
    const employeeIds = requests.flatMap((r) => [r.employeeId, r.employee.managerId]);
    return this.load(user.orgId, { OR: [{ id: { in: unique(ids) } }, { employee: { id: { in: unique(employeeIds) } } }] }, handovers);
  }

  /** Everyone who could approve one request at any of its levels, plus `viewerId`. */
  async approversOf(orgId: string, req: RoutedPeople, viewerId?: string) {
    const handovers = await this.delegations.active(orgId);
    const ids = [viewerId, ...req.approvals.map((l) => l.userId), ...handovers.flatMap((h) => [h.fromUserId, h.toUserId])];
    const roles: (UserRole | null)[] = ['HR_ADMIN', 'SUPER_ADMIN', ...req.approvals.map((l) => (l.kind === 'ROLE' ? l.role : null))];
    return this.load(orgId, {
      OR: [{ id: { in: unique(ids) } }, { employee: { id: { in: unique([req.employeeId, req.employee.managerId]) } } }, { role: { in: unique(roles) } }],
    }, handovers);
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
    return { byId, userOfEmployee, admins, handovers };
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
    return { base, all: DelegationService.withStandIns(base, p.handovers, requester) };
  }

  /** The plain rule when a request has no chain: its manager, or any HR/super admin. */
  private legacy(req: Pick<RoutedRequest, 'employeeId' | 'employee'>, p: OrgPeople) {
    const requester = p.userOfEmployee.get(req.employeeId) ?? null;
    const manager = this.resolve({ kind: 'MANAGER', role: null, userId: null }, req, p).base;
    const base = [...new Set([...manager, ...p.admins])].filter((id) => id !== requester);
    return { base, all: DelegationService.withStandIns(base, p.handovers, requester) };
  }

  private map(levels: Level[], req: Pick<RoutedRequest, 'employeeId' | 'employee'>, p: OrgPeople): ApproverMap {
    return new Map(levels.map((l) => [l.level, this.resolve(l, req, p).all]));
  }

  /** Whether `user` may decide this request now, and whose approval they stand in for. Keep decidableWhere() in step with this. */
  access(req: RoutedRequest, user: JwtPayload, p: OrgPeople) {
    const none = { canDecide: false, level: null as number | null, coveringFor: null as string | null };
    if (req.status !== 'PENDING') return none;
    if (req.employeeId === user.employeeId && user.role !== 'SUPER_ADMIN') return none;
    const admin = isAdminRole(user.role) && !!p.byId.get(user.sub)?.isActive;
    let who: { base: string[]; all: string[] };
    let level: number | null = null;
    if (req.approvals.length) {
      const cur = currentLevel(req.approvals);
      if (!cur) return { ...none, canDecide: admin };
      level = cur.level;
      who = this.resolve(cur, req, p);
    } else {
      who = this.legacy(req, p);
    }
    if (admin) return { canDecide: true, level, coveringFor: null };
    if (!who.all.includes(user.sub)) return { ...none, level };
    return { canDecide: true, level, coveringFor: DelegationService.coveringFor(user.sub, who.base, p.handovers) };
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
    return { base, all: DelegationService.withStandIns(base, p.handovers, requester) };
  }

  /** Who should hear that a request is waiting: the current level's deciders, or HR when only HR can decide. */
  waitingOn(req: RoutedRequest, p: OrgPeople) {
    const cur = currentLevel(req.approvals);
    const ids = cur ? this.resolve(cur, req, p).all : req.approvals.length ? p.admins : this.firstAsked(req, p).all;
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
          const next = advance(levels, this.map(levels, req, p), user.sub);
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

  private label(l: Pick<LeaveApproval, 'kind' | 'role' | 'userId'>, p: OrgPeople) {
    if (l.kind === 'MANAGER') return 'Manager';
    if (l.kind === 'ROLE') return l.role ? ROLE_LABEL[l.role] : 'Role';
    return (l.userId && p.byId.get(l.userId)?.name) ?? 'Named approver';
  }

  /** What the UI shows about routing: can you decide, who is it waiting on, and who decided what so far. */
  describe(req: RoutedRequest, user: JwtPayload, p: OrgPeople) {
    const a = this.access(req, user, p);
    const name = (id: string | null) => (id ? p.byId.get(id)?.name ?? 'Former user' : null);
    const cur = currentLevel(req.approvals);
    const sorted = [...req.approvals].sort((x, y) => x.level - y.level);
    return {
      canDecide: a.canDecide,
      coveringFor: name(a.coveringFor),
      level: cur?.level ?? null,
      totalLevels: sorted.length,
      waitingOn: req.status !== 'PENDING' ? null : cur ? this.label(cur, p) : req.approvals.length ? 'HR admin' : null,
      trail: sorted.map((l) => ({
        level: l.level,
        label: this.label(l, p),
        status: l.status,
        decidedBy: name(l.decidedBy),
        onBehalfOf: name(l.onBehalfOf),
        decidedAt: l.decidedAt?.toISOString() ?? null,
        note: l.note,
        auto: l.auto,
      })),
    };
  }
}
