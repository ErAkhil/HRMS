import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { AuthService } from './auth.service';
import type { GoogleTokenVerifier } from './google-token.verifier';
import { RevokedSessionsService } from './revoked-sessions.service';
import type { SessionStateService } from './session-state.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import type { JwtPayload } from './types/jwt-payload.type';

const SECRETS: Record<string, string> = { JWT_ACCESS_SECRET: 'a', JWT_REFRESH_SECRET: 'r' };
const user = { id: 'u1', email: 'k@x.test', role: 'EMPLOYEE', orgId: 'o1', tokenVersion: 0, isActive: true, org: { name: 'X', plan: 'PRO' }, employee: { id: 'e1' } };

function setup() {
  const revokedRows = new Set<string>();
  const session = {
    findUnique: jest.fn(({ where }: { where: { sessionToken: string } }) => Promise.resolve(revokedRows.has(where.sessionToken) ? { id: 's' } : null)),
    createMany: jest.fn(({ data }: { data: { sessionToken: string }[] }) => { data.forEach((d) => revokedRows.add(d.sessionToken)); return Promise.resolve({ count: 1 }); }),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
  };
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue(user) },
    session,
    $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  } as unknown as PrismaService;
  const config = { get: (k: string) => SECRETS[k] } as unknown as ConfigService;
  const jwt = new JwtService();
  const revoked = new RevokedSessionsService(config, prisma, new RedisService());
  const auth = new AuthService(prisma, jwt, config, {} as GoogleTokenVerifier, revoked);
  const state = { get: () => Promise.resolve({ active: true, tokenVersion: 0, mustChangePassword: false, role: 'EMPLOYEE' }) };
  const strategy = new JwtStrategy(config, state as unknown as SessionStateService, revoked);
  const useAccess = (token: string) => strategy.validate({ path: '/employees' } as Request, jwt.verify<JwtPayload>(token, { secret: 'a' }));
  return { auth, session, jwt, useAccess };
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

  it('stops the sign-in\'s access tokens at once, earlier ones included', async () => {
    const { auth, useAccess } = setup();
    const first = await auth.issueTokens('u1');
    const second = await auth.refresh(first.refreshToken);
    await expect(useAccess(second.accessToken)).resolves.toHaveProperty('sub', 'u1');
    await auth.logout(second.refreshToken);
    await expect(useAccess(second.accessToken)).rejects.toThrow('Session has been signed out');
    await expect(useAccess(first.accessToken)).rejects.toThrow('Session has been signed out');
  });

  it('leaves other sign-ins of the same person working', async () => {
    const { auth, useAccess } = setup();
    const laptop = await auth.issueTokens('u1');
    const phone = await auth.issueTokens('u1');
    await auth.logout(laptop.refreshToken);
    await expect(auth.refresh(phone.refreshToken)).resolves.toHaveProperty('accessToken');
    await expect(useAccess(phone.accessToken)).resolves.toHaveProperty('sub', 'u1');
  });

  it('revokes an old token without a sign-in id by its own hash', async () => {
    const { auth, jwt } = setup();
    const old = jwt.sign({ sub: 'u1', tv: 0 }, { secret: 'r', expiresIn: 600 });
    await auth.logout(old);
    await expect(auth.refresh(old)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('keeps an access token without a sign-in id working until it expires', async () => {
    const { useAccess, jwt } = setup();
    const old = jwt.sign({ sub: 'u1', tv: 0 }, { secret: 'a', expiresIn: 600 });
    await expect(useAccess(old)).resolves.toHaveProperty('sub', 'u1');
  });

  it('ignores a forged token', async () => {
    const { auth, session } = setup();
    await auth.logout('not-a-token');
    expect(session.createMany).not.toHaveBeenCalled();
  });
});
