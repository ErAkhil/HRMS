import type { UserRole } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { DelegationService, Handover } from './delegation.service';
import { LeaveApprovalsService, type OrgPeople, type RoutedRequest } from './leave-approvals.service';
import { LeaveService } from './leave.service';
import type { LeaveRequestsQueryDto } from './dto/leave-requests-query.dto';
import { toDate } from './leave-dates';

type Row = Record<string, unknown>;
const at = (v: unknown) => (v instanceof Date ? v.getTime() : v) as number;
const OPS: Record<string, (value: unknown, arg: unknown) => boolean> = {
  in: (v, a) => (a as unknown[]).includes(v),
  notIn: (v, a) => !(a as unknown[]).includes(v),
  not: (v, a) => v !== a,
  gte: (v, a) => at(v) >= at(a),
  lte: (v, a) => at(v) <= at(a),
  lt: (v, a) => at(v) < at(a),
  contains: (v, a) => String(v).toLowerCase().includes(String(a).toLowerCase()),
  mode: () => true,
};

/** Evaluates the Prisma filters used here, so the real queries run against rows in memory. Unknown shapes throw. */
function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([key, want]) => {
    if (want === undefined) return true;
    if (key === 'OR') return (want as Row[]).some((w) => matches(row, w));
    if (key === 'NOT') return !matches(row, want as Row);
    if (key === 'AND') return (want as Row[]).every((w) => matches(row, w));
    if (!(key in row)) throw new Error(`Unknown field ${key}`);
    const value = row[key];
    if (want === null || typeof want !== 'object') return value === want;
    const arg = want as Row;
    if (Array.isArray(value)) {
      if (arg.some) return (value as Row[]).some((v) => matches(v, arg.some as Row));
      if (arg.none) return !(value as Row[]).some((v) => matches(v, arg.none as Row));
      throw new Error(`Unknown list filter on ${key}`);
    }
    if (Object.keys(arg).every((k) => k in OPS)) return Object.entries(arg).every(([op, a]) => OPS[op](value, a));
    return value !== null && matches(value as Row, arg);
  });
}

// w4 has no login, w5 reports to someone without an approving role, w3's manager has left.
const STAFF: [user: string | null, employee: string | null, role: UserRole, manager: string | null, active?: boolean][] = [
  ['boss', 'e-boss', 'MANAGER', 'e-hr'],
  ['other', 'e-other', 'MANAGER', 'e-boss'],
  ['gone', 'e-gone', 'MANAGER', null, false],
  ['hr', 'e-hr', 'HR_ADMIN', null],
  ['owner', null, 'SUPER_ADMIN', null],
  ['w1', 'e-w1', 'EMPLOYEE', 'e-boss'],
  ['w2', 'e-w2', 'EMPLOYEE', 'e-other'],
  ['w3', 'e-w3', 'EMPLOYEE', 'e-gone'],
  [null, 'e-w4', 'EMPLOYEE', 'e-boss'],
  ['w5', 'e-w5', 'EMPLOYEE', 'e-w1'],
];
const USERS = STAFF.flatMap(([id, employee, role, , active = true]) => (id
  ? [{ id, orgId: 'o1', role, email: `${id}@x.com`, isActive: active, employee: employee && { id: employee, firstName: id, lastName: 'X', isActive: true } }]
  : []));
const viewer = (id: string) => {
  const u = USERS.find((x) => x.id === id)!;
  return { sub: id, orgId: 'o1', role: u.role, employeeId: (u.employee || null)?.id ?? null } as JwtPayload;
};

const level = (n: number, kind: string, extra: Row = {}): Row => ({ level: n, kind, role: null, userId: null, status: 'PENDING', decidedBy: null, onBehalfOf: null, decidedAt: null, note: null, auto: false, autoApprove: false, ...extra });
const CHAINS: Row[][] = [
  [],
  [level(1, 'MANAGER')],
  ...['boss', 'other', 'gone', 'hr', 'w1'].map((userId) => [level(1, 'USER', { userId })]),
  ...['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'].map((role) => [level(1, 'ROLE', { role })]),
  [level(1, 'MANAGER', { status: 'APPROVED', decidedBy: 'boss' }), level(2, 'USER', { userId: 'other' })],
  [level(1, 'USER', { userId: 'other' }), level(2, 'MANAGER', { status: 'WAITING' })],
  [level(1, 'MANAGER', { status: 'SKIPPED' })],
];
const DECIDED: [string, Row[]][] = [
  ['APPROVED', []],
  ['REJECTED', [level(1, 'USER', { userId: 'other', status: 'REJECTED', decidedBy: 'other', onBehalfOf: 'boss' })]],
  ['CANCELLED', [level(1, 'MANAGER', { status: 'WAITING' })]],
];

let n = 0;
const request = (employeeId: string, managerId: string | null, status: string, approvals: Row[], orgId = 'o1') => {
  // Three requests share each creation time, so the order depends on the id as well.
  const createdAt = new Date(Date.UTC(2026, 0, 1) + Math.floor(n / 3) * 60_000);
  return {
    id: `r${String(++n).padStart(4, '0')}`, employeeId, status, approvals, createdAt, updatedAt: createdAt,
    leaveType: n % 2 ? 'ANNUAL' : 'SICK', reason: `Trip ${n}`, days: 1, approvedAt: null, cancelledAt: null,
    startDate: toDate('2026-06-01'), endDate: toDate(n % 4 < 2 ? '2026-06-01' : '2099-06-01'),
    // e-gone has left: their open requests leave every queue and can't be decided.
    employee: { orgId, managerId, isActive: employeeId !== 'e-gone', firstName: employeeId, lastName: 'X', avatarUrl: null, department: null },
  };
};
const REQUESTS = [
  ...STAFF.flatMap(([, employee, , manager]) => (employee
    ? [...CHAINS.map((c) => request(employee, manager, 'PENDING', c)), ...DECIDED.map(([s, c]) => request(employee, manager, s, c))]
    : [])),
  // Another company's request must stay hidden even when it names people from this one.
  request('e-x', 'e-boss', 'PENDING', [level(1, 'USER', { userId: 'boss' })], 'o2'),
  request('e-x', null, 'APPROVED', [level(1, 'USER', { userId: 'boss', status: 'APPROVED', decidedBy: 'boss' })], 'o2'),
];

const h = (fromUserId: string, toUserId: string, createdBy = fromUserId): Handover => ({ fromUserId, toUserId, createdBy });
const HANDOVERS: [string, Handover[]][] = [
  ['no handovers', []],
  ['a manager to another', [h('boss', 'other')]],
  ['an admin to a manager', [h('hr', 'boss')]],
  ['several to one person', [h('boss', 'other'), h('hr', 'other'), h('gone', 'other')]],
  ['one made by a requester', [h('boss', 'other', 'w1'), h('hr', 'boss', 'other')]],
  ['one to a former manager', [h('boss', 'w2')]],
  ['a chain of handovers', [h('hr', 'boss'), h('boss', 'other')]],
];

function setup(handovers: Handover[]) {
  const users = jest.fn(({ where }: { where: Row }) => Promise.resolve(USERS.filter((u) => matches(u, where))));
  const prisma = {
    user: { findMany: users },
    leaveRequest: {
      findMany: ({ where, skip, take }: { where: Row; skip: number; take: number }) => Promise.resolve(REQUESTS
        .filter((r) => matches(r, where))
        .sort((a, b) => at(b.createdAt) - at(a.createdAt) || b.id.localeCompare(a.id))
        .slice(skip, skip + take)),
      count: ({ where }: { where: Row }) => Promise.resolve(REQUESTS.filter((r) => matches(r, where)).length),
    },
  };
  const active = (_org: string, to?: string) => Promise.resolve(handovers.filter((x) => !to || x.toUserId === to));
  const approvals = new LeaveApprovalsService(prisma as never, {} as never, {} as never, { active } as unknown as DelegationService);
  const settings = { context: () => Promise.resolve({ timezone: 'UTC' }) };
  const none = {} as never;
  return { approvals, users, service: new LeaveService(prisma as never, settings as never, none, none, none, none, approvals) };
}

/** Everyone in the company, the way the routing rules were loaded before lists had pages. */
function everyone(handovers: Handover[]): OrgPeople {
  const people = USERS.map((u) => ({ id: u.id, role: u.role, email: u.email, isActive: u.isActive, employeeId: u.employee ? u.employee.id : null, name: u.employee ? `${u.id} X` : u.email }));
  return {
    byId: new Map(people.map((p) => [p.id, p])),
    userOfEmployee: new Map(people.flatMap((p) => (p.employeeId ? [[p.employeeId, p.id] as const] : []))),
    admins: people.filter((p) => p.isActive && (p.role === 'HR_ADMIN' || p.role === 'SUPER_ADMIN')).map((p) => p.id),
    handovers,
    complete: true,
  };
}

async function allPages(service: LeaveService, user: JwtPayload, query: LeaveRequestsQueryDto, pageSize: number) {
  const first = await service.getRequests(user, { ...query, pageSize });
  const items = [...first.items];
  for (let page = 2; page <= Math.ceil(first.total / pageSize); page++) items.push(...(await service.getRequests(user, { ...query, page, pageSize })).items);
  return { ...first, items };
}

const newestFirst = [...REQUESTS].sort((a, b) => at(b.createdAt) - at(a.createdAt) || b.id.localeCompare(a.id));
const VIEWERS = USERS.filter((u) => u.isActive).map((u) => u.id);

describe('leave approvals, page by page', () => {
  describe.each(HANDOVERS)('with %s', (_name, handovers) => {
    it.each(VIEWERS)('gives %s exactly the requests they can decide, decided or oversee', async (id) => {
      const user = viewer(id);
      const { service, approvals } = setup(handovers);
      const people = everyone(handovers);
      const admin = user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN';
      const expected = newestFirst.filter((r) => r.employee.orgId === 'o1' && r.employeeId !== user.employeeId && !(r.status === 'PENDING' && !r.employee.isActive) && (
        approvals.access(r as unknown as RoutedRequest, user, people).canDecide
        || r.approvals.some((a) => a.decidedBy === id)
        || admin || (user.role === 'MANAGER' && r.employee.managerId === user.employeeId)
      ));

      const { items, total, pending } = await allPages(service, user, { scope: 'approvals' }, 7);
      expect(items.map((r) => r.id)).toEqual(expected.map((r) => r.id));
      expect(total).toBe(expected.length);
      expect(pending).toBe(expected.filter((r) => r.status === 'PENDING').length);
      // Loading only the people involved must not change who can decide, who is covered for, or a name.
      expect(items.map((r) => r.approval)).toEqual(expected.map((r) => approvals.describe(r as unknown as RoutedRequest, user, people)));
    });
  });

  it('counts everything waiting while the page and total follow the filters', async () => {
    const { service } = setup([]);
    const all = await service.getRequests(viewer('hr'), { scope: 'approvals', status: 'PENDING', pageSize: 2 });
    const sick = await service.getRequests(viewer('hr'), { scope: 'approvals', status: 'PENDING', leaveType: 'SICK', pageSize: 2, page: 2 });
    expect(all).toMatchObject({ total: all.pending, page: 1, pageSize: 2 });
    expect(all.items).toHaveLength(2);
    expect(sick).toMatchObject({ pending: all.pending, page: 2 });
    expect(sick.total).toBeLessThan(all.total);
    expect(sick.items.every((r) => r.leaveType === 'SICK')).toBe(true);
  });

  it('searches names and reasons without widening what is visible', async () => {
    const { service } = setup([]);
    const { items } = await allPages(service, viewer('boss'), { scope: 'approvals', search: ' E-W1  trip ' }, 5);
    expect(items.length).toBeGreaterThan(5);
    expect(new Set(items.map((r) => r.employeeId))).toEqual(new Set(['e-w1']));
    expect((await service.getRequests(viewer('w3'), { scope: 'approvals', search: 'e-w1' })).total).toBe(0);
  });

  it("doesn't load the whole company for a page", async () => {
    const { service, users } = setup([]);
    const { items } = await service.getRequests(viewer('other'), { scope: 'approvals', search: 'e-w2', pageSize: 1 });
    expect(items).toHaveLength(1);
    const loaded = (await Promise.all(users.mock.results.map((r) => r.value as Promise<{ id: string }[]>))).flat().map((u) => u.id);
    expect(loaded).not.toContain('w1');
    expect(loaded).not.toContain('w5');
  });
});

describe('approvers of one request', () => {
  it.each(HANDOVERS)('match the full company with %s', async (_name, handovers) => {
    const { approvals } = setup(handovers);
    const full = everyone(handovers);
    for (const r of REQUESTS.filter((x) => x.employee.orgId === 'o1' && x.status === 'PENDING') as unknown as RoutedRequest[]) {
      for (const id of VIEWERS) {
        const people = await approvals.approversOf('o1', r, id);
        expect(approvals.access(r, viewer(id), people)).toEqual(approvals.access(r, viewer(id), full));
        expect(approvals.waitingOn(r, people).sort()).toEqual(approvals.waitingOn(r, full).sort());
      }
    }
  });
});

describe('my own leave', () => {
  it('splits into open and history with nothing lost or repeated', async () => {
    const { service } = setup([]);
    const mine = REQUESTS.filter((r) => r.employeeId === 'e-w1');
    const open = await allPages(service, viewer('w1'), { scope: 'mine', view: 'open' }, 4);
    const history = await allPages(service, viewer('w1'), { scope: 'mine', view: 'history' }, 4);
    expect([...open.items, ...history.items].map((r) => r.id).sort()).toEqual(mine.map((r) => r.id).sort());
    expect(open.items.every((r) => r.status === 'PENDING' || (r.status === 'APPROVED' && r.endDate > '2090'))).toBe(true);
    expect(history.pending).toBe(CHAINS.length);
  });

  it('is empty for someone without an employee profile', async () => {
    await expect(setup([]).service.getRequests(viewer('owner'), { scope: 'mine' })).resolves.toMatchObject({ items: [], total: 0, pending: 0 });
  });
});
