import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TtlCache } from '../common/utils/ttl-cache';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { lifetimeSeconds } from './token-lifetime';

/** The sessions-table row that marks a signed-out sign-in; written by AuthService.logout, kept until its refresh token expires. */
export const revokedSessionKey = (sid: string) => `revoked-refresh:${sid}`;

const REDIS_PREFIX = 'revoked-sid:';
const CHANNEL = 'sessions:revoked';
// Without Redis (one server) a sign-out here is seen at once; this only bounds how long a server that
// lost Redis may miss a sign-out made on another server.
const DB_RECHECK_MS = 3_000;

export type RevokedSession = { userId: string; sid: string };

/**
 * Signed-out sign-ins, so their access tokens stop working at once instead of when they expire.
 * Redis holds each one for an access token's lifetime, which every server reads; without Redis, or while it is down,
 * the sessions table answers.
 */
@Injectable()
export class RevokedSessionsService {
  private readonly logger = new Logger(RevokedSessionsService.name);
  private readonly ttlSeconds: number;
  private readonly revoked: TtlCache<true>;
  private readonly notRevoked = new TtlCache<true>(DB_RECHECK_MS);
  private readonly listeners: ((session: RevokedSession) => void)[] = [];
  private redisDown = false;

  constructor(config: ConfigService, private readonly prisma: PrismaService, private readonly redis: RedisService) {
    this.ttlSeconds = lifetimeSeconds(config.get<string>('JWT_ACCESS_EXPIRES'), 900);
    this.revoked = new TtlCache<true>(this.ttlSeconds * 1000);
    redis.subscribe(CHANNEL, (payload) => this.remember(payload as RevokedSession));
  }

  async revoke(userId: string, sid: string) {
    this.remember({ userId, sid });
    await this.redis.client?.set(REDIS_PREFIX + sid, '1', 'EX', this.ttlSeconds).catch((err: Error) => {
      this.logger.warn(`Could not store the sign-out in Redis, other servers rely on the message: ${err.message}`);
    });
    this.redis.publish(CHANNEL, { userId, sid });
  }

  /** Tokens from before sign-ins had an id can't be revoked one by one; they run out by themselves. */
  async isRevoked(sid: string | undefined): Promise<boolean> {
    if (!sid) return false;
    if (this.revoked.get(sid)) return true;
    const client = this.redis.client;
    if (client) {
      try {
        const found = (await client.exists(REDIS_PREFIX + sid)) > 0;
        this.redisDown = false;
        if (found) this.revoked.set(sid, true);
        return found;
      } catch (err) {
        // Once per outage, not once per request.
        if (!this.redisDown) this.logger.warn(`Redis did not answer, checking the sign-out in the database: ${err instanceof Error ? err.message : String(err)}`);
        this.redisDown = true;
      }
    }
    return this.inDatabase(sid);
  }

  /** Called for sign-outs on any server. Listeners must not throw. */
  onRevoke(listener: (session: RevokedSession) => void) {
    this.listeners.push(listener);
  }

  private async inDatabase(sid: string) {
    if (this.notRevoked.get(sid)) return false;
    const row = await this.prisma.session.findUnique({ where: { sessionToken: revokedSessionKey(sid) }, select: { id: true } });
    if (row) this.revoked.set(sid, true);
    else this.notRevoked.set(sid, true);
    return !!row;
  }

  private remember(session: RevokedSession) {
    this.revoked.set(session.sid, true);
    this.notRevoked.delete(session.sid);
    for (const listener of this.listeners) listener(session);
  }
}
