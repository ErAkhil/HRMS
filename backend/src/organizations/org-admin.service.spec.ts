import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { SessionStateService } from '../auth/session-state.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { InvitationsService } from '../invitations/invitations.service';
import type { SeatLimitService } from '../plan/seat-limit.service';
import type { PrismaService } from '../prisma/prisma.service';
import { OrgAdminService, splitName } from './org-admin.service';

jest.mock('../common/utils/password-hash', () => ({ hash: jest.fn().mockResolvedValue('hashed') }));

type Admin = { id: string; role: string; lastLoginAt: Date | null };
type Existing = { id: string; orgId: string; lastLoginAt?: Date | null; employee: { id: string; isActive?: boolean } | null } | null;

const BOSS = { sub: 'me', orgId: 'o1', role: 'SUPER_ADMIN' } as JwtPayload;
const admin = (id: string, over: Partial<Admin> = {}): Admin => ({ id, role: 'HR_ADMIN', lastLoginAt: null, ...over });

function setup({ admins = [], existing = null, found = true, retired }: { admins?: Admin[]; retired?: number; existing?: Existing; found?: boolean } = {}) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValueOnce(found ? [{ id: 'o2' }] : []).mockResolvedValueOnce([{ highest: 4 }]),
    user: {
      findMany: jest.fn().mockResolvedValue(admins),
      updateMany: jest.fn(({ where }: { where: { id: { in: string[] } } }) => Promise.resolve({ count: retired ?? where.id.in.length })),
      findUnique: jest.fn().mockResolvedValue(existing),
      update: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 'new' }),
    },
    employee: { update: jest.fn(), updateMany: jest.fn(), create: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    invitation: { updateMany: jest.fn() },
    department: { updateMany: jest.fn() },
    organization: { findUniqueOrThrow: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) },
  };
  const prisma = {
    $transaction: jest.fn((work: (client: typeof tx) => Promise<unknown>) => work(tx)),
    organization: { findUnique: jest.fn().mockResolvedValue(found ? { id: 'o2' } : null) },
    user: { findMany: tx.user.findMany },
  };
  const invitations = { inviteAdmins: jest.fn().mockResolvedValue({ sent: 1, failed: 0, skipped: [] }) };
  const audit = { log: jest.fn() };
  const seats = { assertCanAdd: jest.fn().mockResolvedValue({}) };
  const sessions = { invalidate: jest.fn() };
  const service = new OrgAdminService(
    prisma as unknown as PrismaService, audit as unknown as AuditService, sessions as unknown as SessionStateService,
    invitations as unknown as InvitationsService,
    seats as unknown as SeatLimitService,
  );
  const assign = (email = 'New@Apex.com') => service.assign('o2', { name: 'Asha Rao', email }, BOSS, 'ip');
  const resend = () => service.resendInvitation('o2', BOSS, 'ip');
  return { assign, resend, tx, audit, sessions, invitations, seats };
}

describe('OrgAdminService.assign', () => {
  it('invites someone promoted who never signed in, so they have a way in', async () => {
    const { assign, invitations } = setup({ existing: { id: 'u9', orgId: 'o2', lastLoginAt: null, employee: { id: 'e9', isActive: false } } });
    expect(await assign()).toEqual({ created: false, tempPassword: null, invited: true, replaced: 0 });
    expect(invitations.inviteAdmins).toHaveBeenCalledWith('o2', ['u9'], BOSS);
  });

  it('says so when that invitation could not be emailed', async () => {
    const { assign, invitations } = setup({ existing: { id: 'u9', orgId: 'o2', lastLoginAt: null, employee: { id: 'e9' } } });
    invitations.inviteAdmins.mockResolvedValueOnce({ sent: 0, failed: 1, skipped: [] });
    expect(await assign()).toMatchObject({ created: false, invited: false });
  });

  it('is refused while an active admin of the company has signed in', async () => {
    const { assign, tx } = setup({ admins: [admin('a1', { lastLoginAt: new Date() }), admin('a2')] });
    await expect(assign()).rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it('replaces an admin who never signed in: switched off, invitation revoked, reports and departments released', async () => {
    const { assign, tx, sessions } = setup({ admins: [admin('wrong')] });
    tx.employee.findMany.mockResolvedValueOnce([{ id: 'e1', firstName: 'W', lastName: 'R', managerId: null, endDate: null }]);
    await expect(assign()).resolves.toMatchObject({ created: true, replaced: 1 });
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['wrong'] }, orgId: 'o2', role: 'HR_ADMIN', lastLoginAt: null }, data: { isActive: false, tokenVersion: { increment: 1 } },
    });
    expect(tx.invitation.updateMany).toHaveBeenCalledWith({
      where: { userId: { in: ['wrong'] }, acceptedAt: null, revokedAt: null }, data: { revokedAt: expect.any(Date) as unknown },
    });
    expect(tx.department.updateMany).toHaveBeenCalledWith({ where: { orgId: 'o2', headId: { in: ['e1'] } }, data: { headId: null } });
    expect(tx.employee.update).toHaveBeenCalledWith({ where: { id: 'e1' }, data: { isActive: false, endDate: expect.any(Date) as unknown } });
    expect(sessions.invalidate).toHaveBeenCalledWith('wrong');
  });

  it('stops when that admin signs in at the same moment', async () => {
    const { assign, tx } = setup({ admins: [admin('a1')], retired: 0 });
    await expect(assign()).rejects.toThrow('just signed in');
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('never replaces a super admin, and keeps the waiting admin who is named again', async () => {
    await expect(setup({ admins: [admin('boss', { role: 'SUPER_ADMIN' })] }).assign()).rejects.toBeInstanceOf(ConflictException);
    const same = setup({ admins: [admin('u9')], existing: { id: 'u9', orgId: 'o2', employee: null } });
    await expect(same.assign()).resolves.toMatchObject({ created: false, replaced: 0 });
    expect(same.tx.user.updateMany).not.toHaveBeenCalled();
  });

  it('creates an HR admin who has to change the temporary password', async () => {
    const { assign, tx, audit } = setup();
    const result = await assign();
    expect(result.created).toBe(true);
    expect(result.tempPassword).toHaveLength(14);
    expect(tx.user.create).toHaveBeenCalledWith({ data: { email: 'new@apex.com', passwordHash: 'hashed', mustChangePassword: true, role: 'HR_ADMIN', orgId: 'o2' } });
    expect(tx.employee.create).toHaveBeenCalledWith({ data: expect.objectContaining({ employeeCode: 'EMP-0005', firstName: 'Asha', lastName: 'Rao' }) as unknown });
    expect(JSON.stringify(audit.log.mock.calls)).not.toContain(result.tempPassword);
  });

  it('promotes and reactivates someone already in the company, without touching the password', async () => {
    const { assign, tx, sessions, invitations } = setup({ existing: { id: 'u9', orgId: 'o2', lastLoginAt: new Date(), employee: { id: 'e9' } } });
    expect(await assign()).toEqual({ created: false, tempPassword: null, invited: null, replaced: 0 });
    expect(invitations.inviteAdmins).not.toHaveBeenCalled();
    expect(tx.user.update).toHaveBeenCalledWith({ where: { id: 'u9' }, data: { role: 'HR_ADMIN', isActive: true } });
    expect(tx.employee.update).toHaveBeenCalledWith({ where: { id: 'e9' }, data: { isActive: true, exitReason: null, endDate: null } });
    expect(sessions.invalidate).toHaveBeenCalledWith('u9');
  });

  it('checks seats inside the transaction before bringing back an inactive person or adding a new one', async () => {
    const back = setup({ existing: { id: 'u9', orgId: 'o2', employee: { id: 'e9', isActive: false } } });
    await back.assign();
    expect(back.seats.assertCanAdd).toHaveBeenCalledWith('o2', 1, back.tx);
    const fresh = setup();
    await fresh.assign();
    expect(fresh.seats.assertCanAdd).toHaveBeenCalledWith('o2', 1, fresh.tx);
    const active = setup({ existing: { id: 'u9', orgId: 'o2', employee: { id: 'e9', isActive: true } } });
    await active.assign();
    expect(active.seats.assertCanAdd).not.toHaveBeenCalled();
  });

  it('reactivates nobody when the company is full', async () => {
    const full = setup({ existing: { id: 'u9', orgId: 'o2', employee: { id: 'e9', isActive: false } } });
    full.seats.assertCanAdd.mockRejectedValue(new ConflictException('Seat limit reached'));
    await expect(full.assign()).rejects.toBeInstanceOf(ConflictException);
    expect(full.tx.user.update).not.toHaveBeenCalled();
  });

  it('never takes over an account of another company or the owner address', async () => {
    const other = setup({ existing: { id: 'u9', orgId: 'o3', employee: null } });
    await expect(other.assign()).rejects.toBeInstanceOf(ConflictException);
    expect(other.tx.user.update).not.toHaveBeenCalled();
    await expect(setup().assign('admin@monja.com')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('answers 404 for an unknown company', async () => {
    await expect(setup({ found: false }).assign()).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('OrgAdminService.resendInvitation', () => {
  it('emails the waiting admins again and says how many could not be emailed', async () => {
    const { resend, invitations, audit } = setup({ admins: [admin('a1')] });
    await expect(resend()).resolves.toEqual({ sent: 1, failed: 0 });
    expect(invitations.inviteAdmins).toHaveBeenCalledWith('o2', ['a1'], BOSS);
    expect(audit.log).toHaveBeenCalledWith(BOSS, expect.objectContaining({ action: 'org.admin_invited' }));
  });

  it('is refused once an admin has signed in, when there is none, and for an unknown company', async () => {
    const active = setup({ admins: [admin('a1', { lastLoginAt: new Date() }), admin('a2')] });
    await expect(active.resend()).rejects.toBeInstanceOf(ConflictException);
    expect(active.invitations.inviteAdmins).not.toHaveBeenCalled();
    await expect(setup().resend()).rejects.toThrow('Assign one first');
    await expect(setup({ found: false }).resend()).rejects.toBeInstanceOf(NotFoundException);
  });
});

it.each([['Asha', 'Asha', 'Admin'], [' Asha  Devi Rao ', 'Asha', 'Devi Rao']])('splits %j', (full, firstName, lastName) => {
  expect(splitName(full)).toEqual({ firstName, lastName });
});
