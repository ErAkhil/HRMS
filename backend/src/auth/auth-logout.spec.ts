import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import type { GoogleTokenVerifier } from './google-token.verifier';

const SECRETS: Record<string, string> = { JWT_ACCESS_SECRET: 'a', JWT_REFRESH_SECRET: 'r' };
const user = { id: 'u1', email: 'k@x.test', role: 'EMPLOYEE', orgId: 'o1', tokenVersion: 0, isActive: true, org: { name: 'X', plan: 'PRO' }, employee: { id: 'e1' } };

function setup() {
  const revoked = new Set<string>();
  const session = {
    findUnique: jest.fn(({ where }: { where: { sessionToken: string } }) => Promise.resolve(revoked.has(where.sessionToken) ? { id: 's' } : null)),
    createMany: jest.fn(({ data }: { data: { sessionToken: string }[] }) => { data.forEach((d) => revoked.add(d.sessionToken)); return Promise.resolve({ count: 1 }); }),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
  };
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue(user) },
    session,
    $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  const config = { get: (k: string) => SECRETS[k] } as unknown as ConfigService;
  const jwt = new JwtService();
  const auth = new AuthService(prisma as unknown as PrismaService, jwt, config, {} as GoogleTokenVerifier);
  return { auth, session, jwt };
}

describe('signing out', () => {
  it('revokes that sign-in: its refresh token and the ones it was given earlier stop working', async () => {
    const { auth } = setup();
    const first = await auth.issueTokens('u1');
    const second = await auth.refresh(first.refreshToken);
    await auth.logout(second.refreshToken);
    await expect(auth.refresh(second.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(auth.refresh(first.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('leaves other sign-ins of the same person working', async () => {
    const { auth } = setup();
    const laptop = await auth.issueTokens('u1');
    const phone = await auth.issueTokens('u1');
    await auth.logout(laptop.refreshToken);
    await expect(auth.refresh(phone.refreshToken)).resolves.toHaveProperty('accessToken');
  });

  it('revokes an old token without a sign-in id by its own hash', async () => {
    const { auth, jwt } = setup();
    const old = jwt.sign({ sub: 'u1', tv: 0 }, { secret: 'r', expiresIn: 600 });
    await auth.logout(old);
    await expect(auth.refresh(old)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('ignores a forged token', async () => {
    const { auth, session } = setup();
    await auth.logout('not-a-token');
    expect(session.createMany).not.toHaveBeenCalled();
  });
});
