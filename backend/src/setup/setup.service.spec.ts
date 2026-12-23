import { NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { SetupController } from './setup.controller';
import { SetupService } from './setup.service';

const user = { sub: 'u1', orgId: 'o1', employeeId: 'e1', role: 'HR_ADMIN' } as JwtPayload;

function setup(opts: { hrEmail?: string | null; preferences?: unknown; locked?: { preferences: unknown }[] } = {}) {
  const count = (n: number) => jest.fn().mockResolvedValue(n);
  const calls: string[] = [];
  const tx = {
    $queryRaw: jest.fn((sql: TemplateStringsArray) => {
      calls.push(sql.join('?').includes('FOR UPDATE') ? 'lock' : 'read');
      return Promise.resolve(opts.locked ?? [{ preferences: opts.preferences ?? null }]);
    }),
    user: { update: jest.fn(() => { calls.push('write'); return Promise.resolve({}); }) },
  };
  const prisma = {
    organization: { findUnique: jest.fn().mockResolvedValue({ hrEmail: opts.hrEmail ?? null, timezone: 'Asia/Kolkata' }) },
    user: { findUnique: jest.fn().mockResolvedValue({ preferences: opts.preferences ?? null }), count: count(1) },
    department: { count: count(2) },
    employee: { count: jest.fn().mockResolvedValueOnce(5).mockResolvedValueOnce(2) },
    leavePolicy: { count: count(0) },
    holiday: { count: count(4) },
    $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  return { service: new SetupService(prisma as unknown as PrismaService), prisma, tx, calls };
}

describe('SetupController', () => {
  it('is guarded and only for HR and super admins', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, SetupController)).toEqual([JwtAuthGuard, RolesGuard]);
    expect(Reflect.getMetadata(ROLES_KEY, SetupController)).toEqual(['HR_ADMIN', 'SUPER_ADMIN']);
  });
});

describe('SetupService.getProgress', () => {
  it('counts only in the caller\u2019s company', async () => {
    const { service, prisma } = setup({ hrEmail: 'hr@acme.com' });
    await service.getProgress(user);
    expect(prisma.organization.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'o1' } }));
    for (const fn of [prisma.department.count, prisma.employee.count, prisma.leavePolicy.count, prisma.holiday.count, prisma.user.count]) {
      for (const [arg] of fn.mock.calls as [{ where: { orgId: string } }][]) expect(arg.where.orgId).toBe('o1');
    }
  });

  it('leaves out admins, the caller and other years', async () => {
    const { service, prisma } = setup();
    await service.getProgress(user);
    expect(prisma.employee.count).toHaveBeenNthCalledWith(1, { where: { orgId: 'o1', isActive: true, user: { role: { notIn: ['HR_ADMIN', 'SUPER_ADMIN'] } } } });
    expect((prisma.employee.count.mock.calls[1] as [{ where: { managerId?: null } }])[0].where).toHaveProperty('managerId', null);
    expect(prisma.user.count).toHaveBeenCalledWith({ where: { orgId: 'o1', isActive: true, id: { not: 'u1' }, lastLoginAt: { not: null } } });
    const { date } = (prisma.holiday.count.mock.calls[0] as [{ where: { date: { gte: Date; lte: Date } } }])[0].where;
    expect(date.gte.getUTCMonth()).toBe(0);
    expect(date.lte.getUTCFullYear()).toBe(date.gte.getUTCFullYear());
  });

  it('turns the counts into steps', async () => {
    const { service } = setup({ hrEmail: 'hr@acme.com', preferences: { setupDismissed: true } });
    const p = await service.getProgress(user);
    const done = Object.fromEntries(p.steps.map((s) => [s.key, s.done]));
    expect(done).toEqual({ company: true, departments: true, employees: true, managers: false, leavePolicies: false, holidays: true, signIn: true });
    expect(p).toMatchObject({ doneCount: 5, total: 7, dismissed: true });
  });
});

describe('SetupService.setDismissed', () => {
  it('locks the caller\u2019s row in their company and keeps other preferences', async () => {
    const { service, tx, calls } = setup({ preferences: { emailDigest: 'weekly' } });
    await expect(service.setDismissed(user, true)).resolves.toEqual({ dismissed: true });
    expect(calls).toEqual(['lock', 'write']);
    const [, ...values] = tx.$queryRaw.mock.calls[0] as unknown[];
    expect(values).toEqual(['u1', 'o1']);
    expect(tx.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { preferences: { emailDigest: 'weekly', setupDismissed: true } } });
  });

  it('refuses when the account is not in the caller\u2019s company', async () => {
    const { service, tx } = setup({ locked: [] });
    await expect(service.setDismissed(user, false)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.user.update).not.toHaveBeenCalled();
  });
});
