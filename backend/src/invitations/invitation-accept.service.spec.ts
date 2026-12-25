import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import type { SessionStateService } from '../auth/session-state.service';
import { hashToken } from './invitation.logic';
import { INVALID_INVITATION, InvitationAcceptService } from './invitation-accept.service';

jest.mock('../common/utils/password-hash', () => ({ hash: jest.fn().mockResolvedValue('new-hash') }));

const TOKEN = 'a'.repeat(43);
const STRONG = 'Str0ng!Passw0rd';

type Inv = {
  id: string; userId: string; acceptedAt: Date | null; revokedAt: Date | null; expiresAt: Date;
  user: { email: string; isActive: boolean; lastLoginAt: Date | null; employee: { firstName: string } | null };
  org: { name: string };
};

function invitation(over: Partial<Inv> = {}, user: Partial<Inv['user']> = {}): Inv {
  return {
    id: 'i1', userId: 'u1', acceptedAt: null, revokedAt: null, expiresAt: new Date(Date.now() + 60_000),
    org: { name: 'Acme' }, ...over,
    user: { email: 'asha@acme.com', isActive: true, lastLoginAt: null, employee: { firstName: 'Asha' }, ...user },
  };
}

function setup(inv: Inv | null) {
  let current = inv;
  const tx = {
    invitation: {
      updateMany: jest.fn(({ where }: { where: { id?: string; acceptedAt?: null } }) => {
        if (where.id === 'i1' && current && !current.acceptedAt && !current.revokedAt) {
          current = { ...current, acceptedAt: new Date() };
          return Promise.resolve({ count: 1 });
        }
        return Promise.resolve({ count: where.id === 'i1' ? 0 : 2 });
      }),
    },
    user: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    passwordResetToken: { updateMany: jest.fn() },
  };
  const prisma = {
    invitation: { findUnique: jest.fn(() => Promise.resolve(current)) },
    $transaction: jest.fn((work: (client: typeof tx) => Promise<unknown>) => work(tx)),
  };
  const sessions = { invalidate: jest.fn() };
  const service = new InvitationAcceptService(prisma as unknown as PrismaService, sessions as unknown as SessionStateService);
  return { service, prisma, tx, sessions };
}

describe('InvitationAcceptService.check', () => {
  it('finds the invitation by the hash of the token and shows who it is for', async () => {
    const { service, prisma } = setup(invitation());
    await expect(service.check(TOKEN)).resolves.toEqual({ valid: true, email: 'asha@acme.com', firstName: 'Asha', companyName: 'Acme' });
    expect(prisma.invitation.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { tokenHash: hashToken(TOKEN) } }));
  });

  it.each([
    ['unknown', null],
    ['expired', invitation({ expiresAt: new Date(Date.now() - 1000) })],
    ['revoked', invitation({ revokedAt: new Date() })],
    ['accepted', invitation({ acceptedAt: new Date() })],
    ['for an inactive account', invitation({}, { isActive: false })],
    ['for someone who already signed in', invitation({}, { lastLoginAt: new Date() })],
  ])('says only "invalid" when %s', async (_label, inv) => {
    await expect(setup(inv).service.check(TOKEN)).resolves.toEqual({ valid: false });
  });
});

describe('InvitationAcceptService.accept', () => {
  it('sets the password, clears must-change, marks it accepted, revokes other links and signs out old sessions', async () => {
    const { service, tx, sessions } = setup(invitation());
    await expect(service.accept(TOKEN, STRONG)).resolves.toEqual({ email: 'asha@acme.com' });
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', isActive: true, lastLoginAt: null },
      data: { passwordHash: 'new-hash', mustChangePassword: false, passwordChangedAt: expect.any(Date) as unknown, tokenVersion: { increment: 1 } },
    });
    expect(tx.invitation.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', id: { not: 'i1' }, acceptedAt: null, revokedAt: null }, data: { revokedAt: expect.any(Date) as unknown },
    });
    expect(tx.passwordResetToken.updateMany).toHaveBeenCalledWith({ where: { userId: 'u1', usedAt: null }, data: { usedAt: expect.any(Date) as unknown } });
    expect(sessions.invalidate).toHaveBeenCalledWith('u1');
  });

  it('refuses a second use of the same link', async () => {
    const { service } = setup(invitation());
    await service.accept(TOKEN, STRONG);
    await expect(service.accept(TOKEN, STRONG)).rejects.toThrow(INVALID_INVITATION);
  });

  it('refuses when another tab claimed it first', async () => {
    const { service, tx } = setup(invitation());
    tx.invitation.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.accept(TOKEN, STRONG)).rejects.toThrow(INVALID_INVITATION);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it('refuses a weak password before touching anything', async () => {
    const { service, prisma } = setup(invitation());
    await expect(service.accept(TOKEN, 'password123')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses an expired link', async () => {
    const { service, prisma } = setup(invitation({ expiresAt: new Date(Date.now() - 1000) }));
    await expect(service.accept(TOKEN, STRONG)).rejects.toThrow(INVALID_INVITATION);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
