import { Injectable } from '@nestjs/common';
import type { UserRole } from '@prisma/client';
import { TtlCache } from '../common/utils/ttl-cache';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

export type SessionState = { active: boolean; tokenVersion: number; mustChangePassword: boolean; role: UserRole };

// Revocation must bite immediately, not when a 15-minute access token expires. The short cache keeps
// this to roughly one lookup per active user per half minute; writers call invalidate() so their own
// changes take effect on the very next request.
const CACHE_MS = 30_000;
const CHANNEL = 'sessions:invalidated';
const FIELDS = { isActive: true, tokenVersion: true, mustChangePassword: true, role: true } as const;
const MISSING: SessionState = { active: false, tokenVersion: -1, mustChangePassword: false, role: 'EMPLOYEE' };

type SessionRow = { isActive: boolean; tokenVersion: number; mustChangePassword: boolean; role: UserRole };
const stateOf = (user: SessionRow): SessionState =>
  ({ active: user.isActive, tokenVersion: user.tokenVersion, mustChangePassword: user.mustChangePassword, role: user.role });

/** Whether a token of this version may be used, apart from replacing a temporary password (see JwtStrategy). */
export const acceptsToken = (state: SessionState, tokenVersion: number | undefined) =>
  state.active && !state.mustChangePassword && state.tokenVersion === (tokenVersion ?? 0);

@Injectable()
export class SessionStateService {
  private readonly cache = new TtlCache<SessionState>(CACHE_MS);
  private readonly listeners: ((userIds: string[]) => void)[] = [];
  private invalidations = 0;

  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService) {
    redis.subscribe(CHANNEL, (userIds) => this.forget(userIds as string[]));
  }

  async get(userId: string): Promise<SessionState> {
    const cached = this.cache.get(userId);
    if (cached) return cached;

    const startedAt = this.invalidations;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: FIELDS,
    });
    const state = user ? stateOf(user) : MISSING;
    // A write that landed during the lookup may have made this result stale; don't keep it for 30 seconds.
    if (startedAt === this.invalidations) this.cache.set(userId, state);
    return state;
  }

  /** Straight from the database, for many people at once. Deleted accounts are left out. */
  async load(userIds: string[]): Promise<Map<string, SessionState>> {
    const users = await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, ...FIELDS } });
    return new Map(users.map((user) => [user.id, stateOf(user)]));
  }

  invalidate(...userIds: string[]) {
    if (userIds.length === 0) return;
    this.forget(userIds);
    this.redis.publish(CHANNEL, userIds);
  }

  private forget(userIds: string[]) {
    this.invalidations++;
    for (const id of userIds) this.cache.delete(id);
    for (const listener of this.listeners) listener(userIds);
  }

  /** Called after the cache is cleared, so a listener's get() reads the new state. Listeners must not throw. */
  onInvalidate(listener: (userIds: string[]) => void) {
    this.listeners.push(listener);
  }
}
