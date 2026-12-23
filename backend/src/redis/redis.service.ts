import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';

type Handler = (payload: unknown) => void;
type ConnectOptions = { enableOfflineQueue?: boolean; maxRetriesPerRequest?: number | null; commandTimeout?: number };

// A Redis that hangs without closing its connection would otherwise hang every request with it.
const COMMAND_TIMEOUT_MS = 500;

/** Shared memory for several API servers. Without REDIS_URL everything stays in this process, which is right for one server. */
@Injectable()
export class RedisService implements OnApplicationShutdown {
  /** For commands on the request path: fails at once while Redis is down, or soon if it hangs, so callers can fall back. */
  readonly client: Redis | null = null;

  private readonly logger = new Logger(RedisService.name);
  private readonly serverId = randomUUID();
  private readonly handlers = new Map<string, Handler[]>();
  private readonly connections: Redis[] = [];
  private subscriber: Redis | null = null;

  constructor() {
    if (!process.env.REDIS_URL) return;
    this.client = this.connect({ enableOfflineQueue: false, maxRetriesPerRequest: 1, commandTimeout: COMMAND_TIMEOUT_MS });
  }

  /** A connection that waits for Redis to come back instead of failing, for long-lived publishers and subscribers. */
  connect(options: ConnectOptions = { maxRetriesPerRequest: null }): Redis {
    const redis = new Redis(process.env.REDIS_URL ?? '', options);
    let down = false;
    redis.on('error', (err: Error) => {
      if (!down) this.logger.error(`Redis is unreachable: ${err.message}`);
      down = true;
    });
    redis.on('ready', () => {
      if (down) this.logger.log('Redis is reachable again');
      down = false;
    });
    this.connections.push(redis);
    return redis;
  }

  /** Tells the other servers. The sender doesn't hear its own message. */
  publish(channel: string, payload: unknown) {
    this.client?.publish(channel, JSON.stringify({ from: this.serverId, payload })).catch((err: Error) => {
      this.logger.warn(`Could not tell the other servers about ${channel}: ${err.message}`);
    });
  }

  subscribe(channel: string, handler: Handler) {
    if (!this.client) return;
    if (!this.subscriber) {
      this.subscriber = this.connect();
      this.subscriber.on('message', (name: string, raw: string) => this.receive(name, raw));
    }
    this.handlers.set(channel, [...(this.handlers.get(channel) ?? []), handler]);
    void this.subscriber.subscribe(channel).catch((err: Error) => this.logger.error(`Could not listen to ${channel}: ${err.message}`));
  }

  private receive(channel: string, raw: string) {
    const { from, payload } = JSON.parse(raw) as { from: string; payload: unknown };
    if (from !== this.serverId) for (const handler of this.handlers.get(channel) ?? []) handler(payload);
  }

  onApplicationShutdown() {
    for (const redis of this.connections) redis.disconnect();
  }
}
