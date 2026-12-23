import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { EventsGateway } from '../events/events.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import type { AttendanceContextService } from './attendance-context.service';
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

function setup() {
  const findFirst = jest.fn(({ where }: { where: { AND: [Scope, { id: string }] } }) => {
    const [scope, { id }] = where.AND;
    const hit = people.find((p) => p.id === id && p.orgId === scope.orgId && (scope.managerId === undefined || p.managerId === scope.managerId));
    return Promise.resolve(hit ? { orgId: hit.orgId } : null);
  });
  const upsert = jest.fn().mockResolvedValue({});
  const prisma = {
    employee: { findFirst },
    attendanceRecord: { findUnique: jest.fn().mockResolvedValue({ status: 'ABSENT' }), upsert },
  };
  const emitToOrg = jest.fn();
  const service = new AttendanceService(
    prisma as unknown as PrismaService,
    { emitToOrg } as unknown as EventsGateway,
    {} as AttendanceContextService,
  );
  return { service, findFirst, upsert, emitToOrg };
}

describe('AttendanceService.updateStatus', () => {
  it('lets a manager change a direct report', async () => {
    const { service, upsert, emitToOrg } = setup();
    await expect(service.updateStatus('worker', '2026-12-01', 'PRESENT', as('MANAGER', 'boss'))).resolves.toEqual({ success: true });
    expect(upsert).toHaveBeenCalledWith({
      where: { employeeId_date: { employeeId: 'worker', date: new Date('2026-12-01T00:00:00.000Z') } },
      update: { status: 'PRESENT' },
      create: { employeeId: 'worker', date: new Date('2026-12-01T00:00:00.000Z'), status: 'PRESENT' },
    });
    expect(emitToOrg).toHaveBeenCalledWith('o1', 'attendance:status-changed', { employeeId: 'worker', previousStatus: 'ABSENT', status: 'PRESENT' });
  });

  it('refuses a manager on someone who is not their direct report, in or out of the company', async () => {
    const { service, upsert } = setup();
    await expect(service.updateStatus('peer', '2026-12-01', 'PRESENT', as('MANAGER', 'boss'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.updateStatus('hr', '2026-12-01', 'ABSENT', as('MANAGER', 'boss'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.updateStatus('outsider', '2026-12-01', 'PRESENT', as('MANAGER', 'boss'))).rejects.toBeInstanceOf(NotFoundException);
    expect(upsert).not.toHaveBeenCalled();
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
