import type { MailService } from '../mail/mail.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import type { SessionStateService } from './session-state.service';

jest.mock('../common/utils/password-hash', () => ({ hash: jest.fn().mockResolvedValue('hashed'), compare: jest.fn().mockResolvedValue(true) }));

function setup() {
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue({ id: 'u1', isActive: true, orgId: 'o1', email: 'k@x.test', passwordHash: 'h' }), update: jest.fn() },
    passwordResetToken: {
      findUnique: jest.fn().mockResolvedValue({ id: 't1', usedAt: null, expiresAt: new Date(Date.now() + 60_000), user: { id: 'u1', email: 'k@x.test', orgId: 'o1', isActive: true } }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    invitation: { updateMany: jest.fn() },
    $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
  };
  const service = new PasswordService(
    prisma as unknown as PrismaService,
    { issueTokens: jest.fn() } as unknown as AuthService,
    { invalidate: jest.fn() } as unknown as SessionStateService,
    { send: jest.fn(), appUrl: 'http://x' } as unknown as MailService,
  );
  return { service, prisma };
}

const closedLinks = (prisma: ReturnType<typeof setup>['prisma']) => {
  expect(prisma.passwordResetToken.updateMany).toHaveBeenCalledWith({ where: { userId: 'u1', usedAt: null }, data: { usedAt: expect.any(Date) as unknown } });
  expect(prisma.invitation.updateMany).toHaveBeenCalledWith({ where: { userId: 'u1', acceptedAt: null, revokedAt: null }, data: { revokedAt: expect.any(Date) as unknown } });
};

describe('a new password closes open reset links and invitations', () => {
  it('when changed from the profile', async () => {
    const { service, prisma } = setup();
    await service.changePassword('u1', 'Old-pass1!', 'New-pass1!xyz');
    closedLinks(prisma);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('when reset with a link', async () => {
    const { service, prisma } = setup();
    await service.resetWithToken('token', 'New-pass1!xyz');
    closedLinks(prisma);
  });
});
