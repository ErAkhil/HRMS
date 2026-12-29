// Shared test setup for the employees specs. Named *.mock-spec.ts so jest doesn't run it and the build leaves it out.
import type { UserRole } from '@prisma/client';
import type { AuditService } from '../audit/audit.service';
import type { SessionStateService } from '../auth/session-state.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { LeaveBalanceService } from '../leave/leave-balance.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { SeatLimitService } from '../plan/seat-limit.service';
import { seatState } from '../plan/seat-limits.logic';
import { EmployeeAccountsService } from './employee-accounts.service';
import { EmployeeImportService } from './employee-import.service';
import { EmployeeManagersService } from './employee-managers.service';
import { EmployeesService } from './employees.service';

export type Person = {
  id: string;
  orgId: string;
  isActive: boolean;
  managerId: string | null;
  firstName: string;
  lastName: string;
  email: string;
  userId: string;
  startDate: Date;
  endDate: Date | null;
  salary: number;
  user: { role: UserRole; email: string };
  manager?: Person;
};

/** A small company o1 (m1 reports to top, gone is inactive) and x1 in another company o2. */
function people(): Record<string, Person> {
  const person = (id: string, orgId: string, managerId: string | null, isActive = true): Person => ({
    id, orgId, isActive, managerId, firstName: id, lastName: 'L', email: `${id}@x.com`, userId: `u-${id}`, startDate: new Date('2026-01-01'), endDate: null, salary: 1,
    user: { role: 'EMPLOYEE', email: `${id}@x.com` },
  });
  return {
    e1: person('e1', 'o1', null),
    e2: person('e2', 'o1', null),
    m1: person('m1', 'o1', 'top'),
    top: person('top', 'o1', null),
    gone: person('gone', 'o1', null, false),
    x1: person('x1', 'o2', null),
  };
}

type Where = { id?: string | { in?: string[]; notIn?: string[] }; orgId?: string; managerId?: string; isActive?: boolean; email?: { in: string[] } };

export function setup(leaveBalances: object = {}) {
  const table = people();
  const rows = () => Object.values(table);
  const matches = (p: Person, where: Where = {}) =>
    (where.id === undefined || (typeof where.id === 'string' ? p.id === where.id
      : (!where.id.in || where.id.in.includes(p.id)) && !where.id.notIn?.includes(p.id)))
    && (where.orgId === undefined || p.orgId === where.orgId)
    && (where.managerId === undefined || p.managerId === where.managerId)
    && (where.isActive === undefined || p.isActive === where.isActive)
    && (where.email === undefined || where.email.in.includes(p.email));
  let created = 0;
  const revisions: { annualSalary: number; effectiveFrom: string }[] = [];
  type Revision = { annualSalary: number; effectiveFrom: Date };
  const save = (r: Revision) => {
    const effectiveFrom = r.effectiveFrom.toISOString().slice(0, 10);
    revisions.splice(0, revisions.length, ...revisions.filter((x) => x.effectiveFrom !== effectiveFrom), { annualSalary: r.annualSalary, effectiveFrom });
  };
  const employee = {
    findFirst: jest.fn(({ where }: { where: Where }): Promise<unknown> => Promise.resolve(rows().find((p) => matches(p, where)) ?? null)),
    findMany: jest.fn(({ where }: { where?: Where } = {}): Promise<unknown> => Promise.resolve(rows().filter((p) => matches(p, where)))),
    update: jest.fn().mockResolvedValue({ id: 'e1', firstName: 'e1', lastName: 'L', salary: 1 }),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    count: jest.fn().mockResolvedValue(0),
    groupBy: jest.fn(),
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ highest: null }]),
    $executeRaw: jest.fn().mockResolvedValue(0),
    user: {
      create: jest.fn().mockResolvedValue({ id: 'u1' }),
      update: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
    department: {
      findMany: jest.fn().mockResolvedValue([{ id: 'd1', name: 'Sales' }]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn(({ data }: { data: { name: string } }) => Promise.resolve({ id: `dep-${data.name}` })),
    },
    leaveRequest: { findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    claim: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    payrollRun: { findFirst: jest.fn().mockResolvedValue(null) },
    // Salary history: none by default, so the current salary applies; upsert adds to `revisions`.
    salaryRevision: {
      findMany: jest.fn(() => Promise.resolve(revisions.map((r) => ({ annualSalary: r.annualSalary, effectiveFrom: new Date(`${r.effectiveFrom}T00:00:00.000Z`) })))),
      upsert: jest.fn(({ create }: { create: Revision }) => Promise.resolve(save(create))),
      create: jest.fn(({ data }: { data: Revision }) => Promise.resolve(save(data))),
    },
    organization: {
      findUnique: jest.fn().mockResolvedValue({ id: 'o2' }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }),
    },
    employee: {
      ...employee,
      create: jest.fn(() => { created++; return Promise.resolve({ id: `new${created}`, userId: `newuser${created}`, salary: 1 }); }),
    },
  };
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  const sessions = { invalidate: jest.fn() };
  // A roomy plan by default; tests that care about seats change these.
  const seats = {
    assertCanAdd: jest.fn((_orgId: string, adding: number) => Promise.resolve(seatState(5 + adding, 'PRO'))),
    getState: jest.fn(() => Promise.resolve(seatState(5, 'PRO'))),
  };
  // The base client has no create(), so any write made outside a transaction fails the test.
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue(null), update: tx.user.update, findMany: tx.user.findMany, count: tx.user.count },
    employee,
    department: {
      findMany: tx.department.findMany,
      findFirst: jest.fn(({ where }: { where: { id: string; orgId: string } }) =>
        Promise.resolve(where.id === 'd1' && where.orgId === 'o1' ? { id: 'd1' } : null)),
    },
    organization: tx.organization,
    salaryRevision: { findMany: tx.salaryRevision.findMany },
    passwordResetToken: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    jobPosting: { count: jest.fn().mockResolvedValue(0) },
    officeLocation: {
      findFirst: jest.fn(({ where }: { where: { id: string; orgId: string } }) =>
        Promise.resolve(where.id === 'loc1' && where.orgId === 'o1' ? { id: 'loc1' } : null)),
    },
    invitation: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    $transaction: jest.fn((work: ((client: typeof tx) => Promise<unknown>) | Promise<unknown>[]) => (Array.isArray(work) ? Promise.all(work) : work(tx))),
  };
  const db = prisma as unknown as PrismaService;
  const service = new EmployeesService(db, leaveBalances as LeaveBalanceService);
  const accounts = new EmployeeAccountsService(db, sessions as unknown as SessionStateService, audit as unknown as AuditService, seats as unknown as SeatLimitService);
  const managers = new EmployeeManagersService(db, audit as unknown as AuditService);
  const imports = new EmployeeImportService(db, audit as unknown as AuditService, seats as unknown as SeatLimitService);
  const as = (role: UserRole) => ({ sub: 'me', orgId: 'o1', role }) as JwtPayload;
  const create = (by: UserRole, extra: { role?: UserRole; departmentId?: string; managerId?: string } = {}) =>
    accounts.create(
      { firstName: 'A', lastName: 'B', email: 'a@b.test', title: 'T', startDate: '2026-01-01', salary: 1, ...extra },
      as(by),
    );
  const update = (departmentId?: string) =>
    accounts.update('e1', { firstName: 'A', lastName: 'B', title: 'T', salary: 1, departmentId }, as('HR_ADMIN'));
  return { create, update, prisma, tx, service, accounts, managers, imports, as, audit, sessions, seats, table, revisions };
}

export type Setup = ReturnType<typeof setup>;
