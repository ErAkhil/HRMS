import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { EventsGateway } from '../events/events.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import type { AttendanceContextService } from './attendance-context.service';
import type { AuditService } from '../audit/audit.service';
import { AttendanceService } from './attendance.service';

const as = (role: JwtPayload['role'], employeeId: string | null, orgId = 'o1') => ({ sub: 'u', orgId, employeeId, role }) as JwtPayload;

const people = [
  { id: 'boss', orgId: 'o1', managerId: 'hr' },
  { id: 'worker', orgId: 'o1', managerId: 'boss' },
  { id: 'peer', orgId: 'o1', managerId: 'hr' },
  { id: 'hr', orgId: 'o1', managerId: null },
  { id: 'outsider', orgId: 'o2', managerId: 'boss' },
];

type Scope = { orgId: string; managerId?: string };

const flush = () => new Promise((r) => setImmediate(r));

function setup() {
  const findFirst = jest.fn(({ where }: { where: { AND?: [Scope, { id: string }]; id?: string } }) => {
    // The live-event audience lookup.
    if (!where.AND) return Promise.resolve({ userId: `user-${where.id}`, manager: { userId: 'user-boss', isActive: true, user: { role: 'MANAGER', isActive: true } } });
    const [scope, { id }] = where.AND;
    const hit = people.find((p) => p.id === id && p.orgId === scope.orgId && (scope.managerId === undefined || p.managerId === scope.managerId));
    return Promise.resolve(hit ? { orgId: hit.orgId, firstName: 'F', lastName: id, startDate: new Date('2026-01-10T00:00:00Z'), endDate: null } : null);
  });
  const upsert = jest.fn().mockResolvedValue({});
  const prisma = {
    employee: { findFirst },
    user: { findMany: jest.fn().mockResolvedValue([{ id: 'user-hr' }]) },
    attendanceRecord: { findUnique: jest.fn().mockResolvedValue({ status: 'ABSENT' }), upsert },
  };
  const emitToUser = jest.fn();
  const emitToOrg = jest.fn();
  const log = jest.fn();
  const service = new AttendanceService(
    prisma as unknown as PrismaService,
    { emitToUser, emitToOrg } as unknown as EventsGateway,
    { forOrg: () => Promise.resolve({ timezone: 'UTC' }) } as unknown as AttendanceContextService,
    { log } as unknown as AuditService,
  );
  const call = (id: string, date: string, status: Parameters<AttendanceService['updateStatus']>[2], user: JwtPayload) => service.updateStatus(id, date, status, user, '1.2.3.4');
  return { service: { updateStatus: call }, findFirst, upsert, emitToOrg, emitToUser, log };
}

describe('AttendanceService.updateStatus', () => {
  it('lets a manager change a direct report', async () => {
    const { service, upsert, emitToOrg, emitToUser, log } = setup();
    await expect(service.updateStatus('worker', '2026-12-01', 'PRESENT', as('MANAGER', 'boss'))).resolves.toEqual({ success: true });
    expect(upsert).toHaveBeenCalledWith({
      where: { employeeId_date: { employeeId: 'worker', date: new Date('2026-12-01T00:00:00.000Z') } },
      update: { status: 'PRESENT', notes: 'Set manually' },
      create: { employeeId: 'worker', date: new Date('2026-12-01T00:00:00.000Z'), status: 'PRESENT', notes: 'Set manually' },
    });
    expect(log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'attendance.status_changed', details: 'ABSENT → PRESENT', ipAddress: '1.2.3.4' }));
    await flush();
    // Only the person, their manager and HR hear about it, never the whole company.
    expect(emitToOrg).not.toHaveBeenCalled();
    expect(emitToUser.mock.calls.map((c: unknown[]) => c[0]).sort()).toEqual(['user-boss', 'user-hr', 'user-worker']);
    expect(emitToUser).toHaveBeenCalledWith('user-worker', 'attendance:status-changed', { employeeId: 'worker', previousStatus: 'ABSENT', status: 'PRESENT' });
  });

  it('refuses a manager on someone who is not their direct report, in or out of the company', async () => {
    const { service, upsert } = setup();
    await expect(service.updateStatus('peer', '2026-12-01', 'PRESENT', as('MANAGER', 'boss'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.updateStatus('hr', '2026-12-01', 'ABSENT', as('MANAGER', 'boss'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.updateStatus('outsider', '2026-12-01', 'PRESENT', as('MANAGER', 'boss'))).rejects.toBeInstanceOf(NotFoundException);
    expect(upsert).not.toHaveBeenCalled();
  });

  it.each(['HR_ADMIN', 'SUPER_ADMIN'] as const)('never lets %s change their own record either', async (role) => {
    const { service, upsert } = setup();
    await expect(service.updateStatus('hr', '2026-12-01', 'PRESENT', as(role, 'hr'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('refuses future days and days before the start date', async () => {
    const { service, upsert, log } = setup();
    await expect(service.updateStatus('worker', '2030-01-07', 'ON_LEAVE', as('MANAGER', 'boss'))).rejects.toThrow(/future/);
    await expect(service.updateStatus('worker', '2019-01-01', 'PRESENT', as('MANAGER', 'boss'))).rejects.toThrow(/before F worker's start date/);
    expect(upsert).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('never lets a manager change their own record', async () => {
    const { service, upsert, findFirst } = setup();
    await expect(service.updateStatus('boss', '2026-12-01', 'PRESENT', as('MANAGER', 'boss'))).rejects.toThrow('You cannot change your own attendance');
    expect(findFirst).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it.each(['HR_ADMIN', 'SUPER_ADMIN'] as const)('lets %s change anyone in their own company', async (role) => {
    const { service, upsert } = setup();
    for (const id of ['worker', 'boss', 'peer']) {
      await expect(service.updateStatus(id, '2026-12-01', 'REMOTE', as(role, 'hr'))).resolves.toEqual({ success: true });
    }
    expect(upsert).toHaveBeenCalledTimes(3);
  });

  it('never reaches another company, whatever the role', async () => {
    const { service, upsert } = setup();
    for (const role of ['HR_ADMIN', 'SUPER_ADMIN'] as const) {
      await expect(service.updateStatus('outsider', '2026-12-01', 'PRESENT', as(role, 'hr'))).rejects.toBeInstanceOf(NotFoundException);
    }
    expect(upsert).not.toHaveBeenCalled();
  });

  it('refuses employees outright', async () => {
    const { service, findFirst } = setup();
    await expect(service.updateStatus('worker', '2026-12-01', 'PRESENT', as('EMPLOYEE', 'peer'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('sends On Duty through its own form', async () => {
    const { service, upsert } = setup();
    await expect(service.updateStatus('worker', '2026-12-01', 'ON_DUTY', as('HR_ADMIN', 'hr'))).rejects.toThrow('Use Mark On Duty');
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('AttendanceService reports by reach', () => {
  function reports() {
    const findMany = jest.fn().mockResolvedValue([]);
    const groupBy = jest.fn().mockResolvedValue([]);
    const prisma = {
      department: { findMany },
      attendanceRecord: { groupBy },
      employee: { count: jest.fn().mockResolvedValue(0) },
      leaveRequest: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const context = { forOrg: () => Promise.resolve({ timezone: 'UTC' }), isWorkingDay: () => Promise.resolve(true) };
    const service = new AttendanceService(prisma as unknown as PrismaService, {} as EventsGateway, context as unknown as AttendanceContextService, {} as AuditService);
    return { service, findMany, groupBy };
  }

  it('shows employees no department late rates', async () => {
    const { service, findMany } = reports();
    await expect(service.getDeptReport(12, 2026, as('EMPLOYEE', 'peer'))).resolves.toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('limits a manager to their own people and HR to the company', async () => {
    const { service, findMany } = reports();
    await service.getDeptReport(12, 2026, as('MANAGER', 'boss'));
    const people = { AND: [{ orgId: 'o1', managerId: 'boss' }, { isActive: true }] };
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { orgId: 'o1', employees: { some: people } } }));
    await service.getDeptReport(12, 2026, as('HR_ADMIN', 'hr'));
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { orgId: 'o1', employees: { some: { AND: [{ orgId: 'o1' }, { isActive: true }] } } } }));
  });

  it('counts the monthly summary over what the caller may see', async () => {
    const { service, groupBy } = reports();
    const scopeOf = async (user: JwtPayload) => {
      await service.getSummary(12, 2026, user);
      return (groupBy.mock.calls.at(-1) as [{ where: { employee: unknown } }])[0].where.employee;
    };
    expect(await scopeOf(as('EMPLOYEE', 'peer'))).toEqual({ orgId: 'o1', id: 'peer' });
    expect(await scopeOf(as('EMPLOYEE', null))).toEqual({ orgId: 'o1', id: '__none__' });
    expect(await scopeOf(as('MANAGER', 'boss'))).toEqual({ orgId: 'o1', managerId: 'boss' });
    expect(await scopeOf(as('HR_ADMIN', 'hr'))).toEqual({ orgId: 'o1' });
  });

  it("leaves people who have left out of today's headcount", async () => {
    const { service, groupBy } = reports();
    await service.getStats(as('HR_ADMIN', 'hr'));
    expect((groupBy.mock.calls[0] as [{ where: { employee: unknown } }])[0].where.employee).toEqual({ orgId: 'o1', isActive: true });
  });
});
