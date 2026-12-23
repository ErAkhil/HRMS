import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  override get shiftAssignment(): PrismaClient['shiftAssignment'] {
    return super.shiftAssignment;
  }

  constructor() {
    const adapter = new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      // Per server: servers × this must stay under the database's connection limit.
      max: Number(process.env.DATABASE_POOL_SIZE ?? 20),
      // Fail with an error rather than hang when every connection is busy.
      connectionTimeoutMillis: 10_000,
    });
    super({ adapter });
  }

  async onModuleInit() {
    await this.$connect();
  }
}
