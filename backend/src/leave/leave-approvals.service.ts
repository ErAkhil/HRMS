import { ConflictException, Injectable } from '@nestjs/common';
import type { LeaveApproval, LeaveRequest, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PlanService } from '../plan/plan.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { ApprovalChainsService } from './approval-chains.service';
import { DelegationService, type Handover } from './delegation.service';
import { advance, currentLevel, type ApproverMap, type Level } from './approval-routing.logic';

type Person = { id: string; role: UserRole; email: string; name: string; isActive: boolean; employeeId: string | null };

/** Everyone who could approve in an org, loaded once per call and shared across requests. */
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

  async people(orgId: string): Promise<OrgPeople> {
    const [users, handovers] = await Promise.all([
      this.prisma.user.findMany({
        where: { orgId },
        select: { id: true, role: true, email: true, isActive: true, employee: { select: { id: true, firstName: true, lastName: true, isActive: true } } },
      }),
      this.delegations.active(orgId),
    ]);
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

  /** Whether `user` may decide this request now, and whose approval they stand in for. */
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

  /** Who should hear that a request is waiting: the current level's deciders, or HR when only HR can decide. */
  waitingOn(req: RoutedRequest, p: OrgPeople) {
    const cur = currentLevel(req.approvals);
    const ids = cur ? this.resolve(cur, req, p).all : req.approvals.length ? p.admins : [];
    return ids.map((id) => p.byId.get(id)?.email).filter((e): e is string => !!e);
  }

  /** A chain to copy onto a new request from this employee, or null for the plain rule (or below PRO). */
  async prepare(employeeId: string, orgId: string) {
    if (!(await this.plans.hasPlan(orgId, 'PRO'))) return null;
    const steps = await this.chains.stepsFor(employeeId, orgId);
    if (!steps?.length) return null;
    const emp = await this.prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { managerId: true } });
    return { steps, managerId: emp.managerId, people: await this.people(orgId) };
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
   */
  async decide(req: RoutedRequest, user: JwtPayload, status: 'APPROVED' | 'REJECTED', note: string | null, p: OrgPeople, coveringFor: string | null) {
    return this.prisma.$transaction(async (tx) => {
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
      return tx.leaveRequest.findUniqueOrThrow({ where: { id: req.id } });
    });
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
