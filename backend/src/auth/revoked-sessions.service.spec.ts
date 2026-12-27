import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service';
import type { RedisService } from '../redis/redis.service';
import { RevokedSessionsService, revokedSessionKey } from './revoked-sessions.service';

const config = { get: (k: string) => (k === 'JWT_ACCESS_EXPIRES' ? '15m' : undefined) } as unknown as ConfigService;

/** One Redis shared by several servers; `down` makes every command fail. */
function sharedRedis() {
  const keys = new Map<string, { value: string; ttl: number }>();
  const state = { down: false };
  const fail = () => Promise.reject(new Error('Connection is closed'));
  const client = {
    set: jest.fn((key: string, value: string, _ex: string, ttl: number) => (state.down ? fail() : (keys.set(key, { value, ttl }), Promise.resolve('OK')))),
    exists: jest.fn((key: string) => (state.down ? fail() : Promise.resolve(keys.has(key) ? 1 : 0))),
  };
  const server = () => ({ client, subscribe: jest.fn(), publish: jest.fn() }) as unknown as RedisService;
  return { keys, state, client, server };
}

function database(rows: string[] = []) {
  const findUnique = jest.fn(({ where }: { where: { sessionToken: string } }) => Promise.resolve(rows.includes(where.sessionToken) ? { id: 's' } : null));
  return { findUnique, prisma: { session: { findUnique } } as unknown as PrismaService };
}

const noRedis = { client: null, subscribe: jest.fn(), publish: jest.fn() } as unknown as RedisService;

describe('RevokedSessionsService', () => {
  afterEach(() => jest.useRealTimers());

  it('stores a sign-out in Redis for an access token\'s lifetime, so another server refuses it at once', async () => {
    const redis = sharedRedis();
    const { prisma, findUnique } = database();
    const a = new RevokedSessionsService(config, prisma, redis.server());
    const b = new RevokedSessionsService(config, prisma, redis.server());
    expect(await b.isRevoked('s1')).toBe(false);
    await a.revoke('u1', 's1');
    expect(redis.keys.get('revoked-sid:s1')).toEqual({ value: '1', ttl: 900 });
    expect(await b.isRevoked('s1')).toBe(true);
    expect(await b.isRevoked('s2')).toBe(false);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('falls back to the sessions table when Redis does not answer', async () => {
    const redis = sharedRedis();
    redis.state.down = true;
    const { prisma } = database([revokedSessionKey('s1')]);
    const server = new RevokedSessionsService(config, prisma, redis.server());
    expect(await server.isRevoked('s1')).toBe(true);
    expect(await server.isRevoked('s2')).toBe(false);
  });

  it('without Redis, honours its own sign-outs at once and others\' within seconds', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-27T10:00:00Z') });
    const rows: string[] = [];
    const { prisma, findUnique } = database(rows);
    const server = new RevokedSessionsService(config, prisma, noRedis);
    expect(await server.isRevoked('s1')).toBe(false);
    expect(await server.isRevoked('s1')).toBe(false);
    expect(findUnique).toHaveBeenCalledTimes(1);

    rows.push(revokedSessionKey('s1'));
    jest.advanceTimersByTime(3_001);
    expect(await server.isRevoked('s1')).toBe(true);

    await server.revoke('u1', 's2');
    expect(await server.isRevoked('s2')).toBe(true);
  });

  it('tells listeners, including for sign-outs heard from other servers', async () => {
    const subscribe = jest.fn();
    const redis = { client: null, subscribe, publish: jest.fn() } as unknown as RedisService;
    const server = new RevokedSessionsService(config, database().prisma, redis);
    const heard: string[] = [];
    server.onRevoke(({ sid }) => heard.push(sid));
    await server.revoke('u1', 's1');
    const fromOtherServer = (subscribe.mock.calls[0] as [string, (p: unknown) => void])[1];
    fromOtherServer({ userId: 'u2', sid: 's2' });
    expect(heard).toEqual(['s1', 's2']);
    expect(await server.isRevoked('s2')).toBe(true);
  });

  it('never revokes a token without a sign-in id', async () => {
    const { prisma, findUnique } = database();
    expect(await new RevokedSessionsService(config, prisma, noRedis).isRevoked(undefined)).toBe(false);
    expect(findUnique).not.toHaveBeenCalled();
  });
});
