import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Server, ServerOptions } from 'socket.io';
import { RedisService } from './redis.service';

/** Carries chat and call events between API servers, so two people needn't be connected to the same one. */
export class RedisIoAdapter extends IoAdapter {
  private readonly redis: RedisService;

  constructor(app: INestApplicationContext) {
    super(app);
    this.redis = app.get(RedisService);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const server = super.createIOServer(port, options) as Server;
    if (this.redis.client) server.adapter(createAdapter(this.redis.connect(), this.redis.connect()));
    return server;
  }
}
