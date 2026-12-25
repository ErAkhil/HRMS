import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { ReimbursementsService } from './reimbursements.service';

const as = (role: JwtPayload['role'], employeeId: string | null = 'me') => ({ sub: 'u1', orgId: 'o1', employeeId, role }) as JwtPayload;
const own = { employeeId: 'me' };
const inOrg = { employee: { orgId: 'o1' } };
const NOT = { status: 'PENDING', employee: { isActive: false } };
const everyone = { ...inOrg, NOT };
const team = { employee: { orgId: 'o1', managerId: 'me' }, NOT };

function setup(found: { employeeId: string; status: string; employee?: { isActive: boolean } } | null = null, count = 1, savedStatus = found?.status) {
  const claim = {
    findMany: jest.fn().mockResolvedValue([{ id: 'c1', amount: '12.50' }]),
    count: jest.fn().mockResolvedValue(51),
    groupBy: jest.fn().mockResolvedValue([
      { status: 'PENDING', _count: { _all: 30 }, _sum: { amount: '1500.50' } },
      { status: 'REJECTED', _count: { _all: 40 }, _sum: { amount: '9' } },
    ]),
    findFirst: jest.fn().mockResolvedValue(found),
    updateMany: jest.fn().mockResolvedValue({ count }),
    findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'c1', amount: '12.50', status: savedStatus }),
  };
  const audit = { log: jest.fn() };
  return { service: new ReimbursementsService({ claim } as unknown as PrismaService, audit as unknown as AuditService), claim, audit };
}

describe('ReimbursementsService.getClaims', () => {
  it.each([
    ['an employee their own', as('EMPLOYEE'), [own]],
    ['a manager their own and their direct reports’', as('MANAGER'), [own, team]],
    ['HR everyone’s', as('HR_ADMIN'), [own, everyone]],
    ['an admin without an employee profile everyone’s', as('SUPER_ADMIN', null), [everyone]],
  ])('shows %s', async (_who, user, either) => {
    const { service, claim } = setup();
    const where = { AND: [{ ...inOrg, OR: either }, { status: 'PENDING' }] };
    await expect(service.getClaims({ status: 'PENDING', page: 3 }, user)).resolves.toMatchObject({ items: [{ id: 'c1', amount: 12.5 }], total: 51, page: 3, pageSize: 25 });
    expect(claim.findMany).toHaveBeenCalledWith(expect.objectContaining({ where, skip: 50, take: 25, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }));
    expect(claim.count).toHaveBeenCalledWith({ where });
  });

  it.each(['EMPLOYEE', 'MANAGER'] as const)('shows nothing to a %s without an employee profile', async (role) => {
    const { service, claim } = setup();
    await expect(service.getClaims({}, as(role, null))).resolves.toMatchObject({ items: [], total: 0, summary: { count: 0, pending: { count: 0, amount: 0 } } });
    expect(claim.findMany).not.toHaveBeenCalled();
    expect(claim.groupBy).not.toHaveBeenCalled();
  });

  it('totals every claim in reach, not the page or the filters', async () => {
    const { service, claim } = setup();
    const { summary } = await service.getClaims({ status: 'APPROVED', category: 'TRAVEL', search: 'taxi' }, as('HR_ADMIN'));
    expect(summary).toEqual({ pending: { count: 30, amount: 1500.5 }, approved: { count: 0, amount: 0 }, count: 70 });
    expect(claim.groupBy).toHaveBeenCalledWith(expect.objectContaining({ where: { ...inOrg, OR: [own, everyone] } }));
  });

  it('searches every word in the name or description, inside the reach', async () => {
    const { service, claim } = setup();
    await service.getClaims({ category: 'MEALS', search: ' ann  lunch ' }, as('EMPLOYEE'));
    const word = (contains: string) => {
      const text = { contains, mode: 'insensitive' };
      return { OR: [{ employee: { firstName: text } }, { employee: { lastName: text } }, { description: text }] };
    };
    expect(claim.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { AND: [{ ...inOrg, OR: [own] }, { category: 'MEALS' }, word('ann'), word('lunch')] },
    }));
  });
});

describe('deciding a claim', () => {
  const pending = { employeeId: 'worker', status: 'PENDING', employee: { isActive: true } };

  it.each([['approveClaim', 'APPROVED', 'claim.approved'], ['rejectClaim', 'REJECTED', 'claim.rejected']] as const)('%s saves and logs it', async (method, status, action) => {
    const { service, claim, audit } = setup(pending);
    await service[method]('c1', as('MANAGER'), 'ip');
    expect(claim.updateMany).toHaveBeenCalledWith({
      where: { id: 'c1', status: 'PENDING' },
      data: { status, reviewedBy: 'u1', reviewedAt: expect.any(Date) as Date },
    });
    expect(audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action }));
  });

  it('looks only among the claims a manager can see', async () => {
    const { service, claim } = setup(null);
    await expect(service.approveClaim('c1', as('MANAGER'), 'ip')).rejects.toBeInstanceOf(NotFoundException);
    expect(claim.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { AND: [{ ...inOrg, OR: [own, team] }, { id: 'c1' }] },
    }));
    expect(claim.updateMany).not.toHaveBeenCalled();
  });

  it.each(['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'] as const)('refuses a %s their own claim', async (role) => {
    const { service, claim } = setup({ ...pending, employeeId: 'me' });
    await expect(service.approveClaim('c1', as(role), 'ip')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.rejectClaim('c1', as(role), 'ip')).rejects.toBeInstanceOf(ForbiddenException);
    expect(claim.updateMany).not.toHaveBeenCalled();
  });

  it('tells the one who loses a race what the winner saved', async () => {
    const { service, audit } = setup(pending, 0, 'APPROVED');
    await expect(service.rejectClaim('c1', as('HR_ADMIN'), 'ip')).rejects.toThrow('Claim is already approved');
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('refuses a claim that is already decided, and a manager without an employee profile', async () => {
    const decided = setup({ ...pending, status: 'APPROVED' }, 0);
    await expect(decided.service.rejectClaim('c1', as('HR_ADMIN'), 'ip')).rejects.toBeInstanceOf(ConflictException);
    expect(decided.audit.log).not.toHaveBeenCalled();
    const { service, claim } = setup(pending);
    await expect(service.approveClaim('c1', as('MANAGER', null), 'ip')).rejects.toBeInstanceOf(NotFoundException);
    expect(claim.findFirst).not.toHaveBeenCalled();
  });
});

describe('deciding a leaver’s claim', () => {
  it('refuses it, since nobody should pay someone who has left without a fresh look', async () => {
    const { service, claim } = setup({ employeeId: 'worker', status: 'PENDING', employee: { isActive: false } });
    await expect(service.approveClaim('c1', as('HR_ADMIN'), 'ip')).rejects.toBeInstanceOf(BadRequestException);
    expect(claim.updateMany).not.toHaveBeenCalled();
  });
});

describe('submitting, fixing and withdrawing a claim', () => {
  function owner(found: { employeeId: string; status: string; amount: string } | null = null, twin: unknown = null) {
    const tx = {
      $executeRaw: jest.fn(),
      claim: { findFirst: jest.fn().mockResolvedValue(twin), create: jest.fn().mockResolvedValue({ id: 'c9' }) },
    };
    const claim = {
      findFirst: jest.fn().mockResolvedValue(found),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'c1', amount: '20.00' }),
    };
    const prisma = {
      claim,
      organization: { findUnique: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) },
      employee: { findFirst: jest.fn().mockResolvedValue({ startDate: new Date('2024-01-01T00:00:00Z') }) },
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    };
    const audit = { log: jest.fn() };
    return { service: new ReimbursementsService(prisma as unknown as PrismaService, audit as unknown as AuditService), tx, claim, audit };
  }
  const body = { category: 'TRAVEL' as const, amount: 100, description: 'Taxi home' };

  it('refuses an identical claim sent again within the window, checked under a lock', async () => {
    const { service, tx } = owner(null, { id: 'c0' });
    await expect(service.submitClaim({ ...body, date: '2026-06-01' }, as('EMPLOYEE'))).rejects.toBeInstanceOf(ConflictException);
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect((tx.claim.findFirst.mock.calls[0] as [{ where: unknown }])[0].where).toMatchObject({ employeeId: 'me', category: 'TRAVEL', amount: 100, date: new Date('2026-06-01T00:00:00Z') });
    expect(tx.claim.create).not.toHaveBeenCalled();
  });

  it('refuses dates far in the past or before the start date', async () => {
    const { service, tx } = owner();
    await expect(service.submitClaim({ ...body, date: '1990-01-01' }, as('EMPLOYEE'))).rejects.toThrow(/more than a year ago|before your start/);
    expect(tx.claim.create).not.toHaveBeenCalled();
  });

  it('lets the owner fix or withdraw only a pending claim of their own', async () => {
    const mine = owner({ employeeId: 'me', status: 'PENDING', amount: '20.00' });
    await mine.service.updateClaim('c1', { amount: 25 }, as('EMPLOYEE'));
    expect((mine.claim.findFirst.mock.calls[0] as [{ where: unknown }])[0].where).toEqual({ id: 'c1', employeeId: 'me', employee: { orgId: 'o1' } });
    expect(mine.claim.updateMany).toHaveBeenCalledWith({ where: { id: 'c1', employeeId: 'me', status: 'PENDING' }, data: { amount: 25 } });
    await mine.service.cancelClaim('c1', as('EMPLOYEE'), 'ip');
    expect(mine.claim.deleteMany).toHaveBeenCalledWith({ where: { id: 'c1', employeeId: 'me', status: 'PENDING' } });
    expect(mine.audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'claim.withdrawn' }));

    const decided = owner({ employeeId: 'me', status: 'APPROVED', amount: '20.00' });
    await expect(decided.service.cancelClaim('c1', as('EMPLOYEE'), 'ip')).rejects.toThrow('This claim is already approved');
    const someoneElses = owner(null);
    await expect(someoneElses.service.updateClaim('c1', { amount: 1 }, as('HR_ADMIN'))).rejects.toBeInstanceOf(NotFoundException);
  });
});
