import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { UserRole } from '@prisma/client';
import type { Request } from 'express';
import { RedisService } from '../redis/redis.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { RevokedSessionsService } from './revoked-sessions.service';
import { SessionStateService } from './session-state.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import type { JwtPayload } from './types/jwt-payload.type';

const row = (role: UserRole, isActive = true) => ({ isActive, tokenVersion: 0, mustChangePassword: false, role });

function setup() {
  const findUnique = jest.fn();
  const sessions = new SessionStateService({ user: { findUnique } } as unknown as PrismaService, new RedisService());
  const strategy = new JwtStrategy({ get: () => 'test' } as unknown as ConfigService, sessions, { isRevoked: () => Promise.resolve(false) } as unknown as RevokedSessionsService);
  const token = { sub: 'u1', orgId: 'o1', role: 'HR_ADMIN', tv: 0 } as JwtPayload;
  const validate = () => strategy.validate({ path: '/employees' } as Request, token);
  return { findUnique, sessions, validate };
}

describe('role of an authenticated request', () => {
  it('follows a role change on the next request, with the same token', async () => {
    const { findUnique, sessions, validate } = setup();
    findUnique.mockResolvedValueOnce(row('HR_ADMIN')).mockResolvedValueOnce(row('EMPLOYEE'));
    expect((await validate()).role).toBe('HR_ADMIN');
    expect((await validate()).role).toBe('HR_ADMIN');
    expect(findUnique).toHaveBeenCalledTimes(1);

    sessions.invalidate('u1');
    expect(await validate()).toMatchObject({ sub: 'u1', orgId: 'o1', role: 'EMPLOYEE' });
  });

  it('does not cache a lookup that was overtaken by an invalidation', async () => {
    const { findUnique, sessions, validate } = setup();
    let finishLookup: (value: ReturnType<typeof row>) => void = () => undefined;
    findUnique
      .mockReturnValueOnce(new Promise((resolve) => { finishLookup = resolve; }))
      .mockResolvedValueOnce(row('EMPLOYEE'));

    const overtaken = validate();
    sessions.invalidate('u1');
    finishLookup(row('HR_ADMIN'));
    await overtaken;
    expect((await validate()).role).toBe('EMPLOYEE');
  });

  it('still rejects deactivated and missing users', async () => {
    const { findUnique, sessions, validate } = setup();
    findUnique.mockResolvedValueOnce(row('HR_ADMIN', false)).mockResolvedValueOnce(null);
    await expect(validate()).rejects.toBeInstanceOf(UnauthorizedException);
    sessions.invalidate('u1');
    await expect(validate()).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
