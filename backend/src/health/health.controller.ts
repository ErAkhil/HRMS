import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

@Controller('health')
@SkipThrottle({ default: true, ip: true })
export class HealthController {
  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService) {}

  /** 503 without a database, so load balancers stop sending people here. Redis being down only loosens limits. */
  @Get()
  async check() {
    const start = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('The database is unreachable');
    }
    const latencyMs = Date.now() - start;
    const redis = this.redis.client ? await this.redis.client.ping().then(() => 'ok', () => 'unreachable') : 'not used';
    return { status: redis === 'unreachable' ? 'degraded' : 'ok', db: 'ok', redis, latencyMs, timestamp: new Date().toISOString() };
  }
}
