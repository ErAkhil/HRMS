import { Injectable, Logger } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { RedisService } from '../redis/redis.service';

// Counts one hit and starts the window on the first. The hit that goes over the limit restarts the clock as the block.
const COUNT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
if hits == tonumber(ARGV[2]) + 1 then redis.call('PEXPIRE', KEYS[1], ARGV[3]) end
return { hits, redis.call('PTTL', KEYS[1]) }`;

const SWEEP_MS = 60_000;
// After a failure, so that a Redis that hangs slows a few requests down and not all of them.
const REDIS_PAUSE_MS = 5_000;

/**
 * Request counts for the rate limiter, shared through Redis when there is one. The throttler's own storage never
 * forgets a caller, and unblocking one stops everyone else's counts from expiring.
 */
@Injectable()
export class RequestCounter implements ThrottlerStorage {
  private readonly logger = new Logger(RequestCounter.name);
  private readonly local = new Map<string, { hits: number; until: number }>();
  private nextSweep = 0;
  private warnedAt = 0;
  private pausedUntil = 0;

  constructor(private readonly redis: RedisService) {}

  async increment(key: string, ttl: number, limit: number, blockDuration: number, name: string) {
    const id = `limit:${name}:${key}`;
    const { hits, leftMs } = await this.count(id, ttl, limit, blockDuration || ttl);
    const seconds = Math.max(1, Math.ceil(leftMs / 1000));
    const isBlocked = hits > limit;
    return { totalHits: hits, timeToExpire: seconds, isBlocked, timeToBlockExpire: isBlocked ? seconds : 0 };
  }

  private async count(id: string, ttl: number, limit: number, block: number) {
    if (this.redis.client && Date.now() >= this.pausedUntil) {
      try {
        const [hits, leftMs] = (await this.redis.client.eval(COUNT, 1, id, ttl, limit, block)) as [number, number];
        return { hits, leftMs };
      } catch (err) {
        this.pausedUntil = Date.now() + REDIS_PAUSE_MS;
        // Counting per server is looser, but better than refusing everyone or not counting at all.
        if (Date.now() - this.warnedAt > SWEEP_MS) {
          this.warnedAt = Date.now();
          this.logger.warn(`Counting requests on this server only: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
    return this.countHere(id, ttl, limit, block);
  }

  private countHere(id: string, ttl: number, limit: number, block: number) {
    const now = Date.now();
    if (now >= this.nextSweep) {
      for (const [key, entry] of this.local) if (entry.until <= now) this.local.delete(key);
      this.nextSweep = now + SWEEP_MS;
    }
    let entry = this.local.get(id);
    if (!entry || entry.until <= now) {
      entry = { hits: 0, until: now + ttl };
      this.local.set(id, entry);
    }
    entry.hits++;
    if (entry.hits === limit + 1) entry.until = now + block;
    return { hits: entry.hits, leftMs: entry.until - now };
  }
}
