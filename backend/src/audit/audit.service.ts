import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { addDays, toDate } from '../leave/leave-dates';

interface LogParams {
  action: string;
  resource: string;
  details?: string;
  severity?: string;
  ipAddress?: string;
}

interface LogFilters {
  from?: string;
  to?: string;
  type?: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(user: JwtPayload, params: LogParams): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          orgId: user.orgId,
          userId: user.sub,
          userEmail: user.email,
          action: params.action,
          resource: params.resource,
          details: params.details ?? null,
          ipAddress: params.ipAddress ?? 'unknown',
          severity: params.severity ?? 'Info',
        },
      });
    } catch (error) {
      this.logger.error(
        `Failed to create audit log: ${params.action} for resource: ${params.resource}`,
        {
          userId: user.sub,
          orgId: user.orgId,
          error: error instanceof Error ? error.message : String(error),
        },
      );
      // Don't throw - audit failures should never impact application flow
      // but they are now logged for operational visibility
    }
  }

  async getLogs(orgId: string, filters?: LogFilters) {
    const rows = await this.prisma.auditLog.findMany({
      where: this.where(orgId, filters),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 500,
    });

    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  /** The number of events behind the same filters as getLogs, which shows at most 500 of them. */
  async countLogs(orgId: string, filters?: LogFilters) {
    return { count: await this.prisma.auditLog.count({ where: this.where(orgId, filters) }) };
  }

  private where(orgId: string, filters: LogFilters = {}): Prisma.AuditLogWhereInput {
    const { from, to, type } = filters;
    const where: Prisma.AuditLogWhereInput = { orgId };
    // Whole UTC days, from the start of `from` to the end of `to`, so the server's own time zone can't shift them.
    if (from || to) where.createdAt = { ...(from ? { gte: toDate(from) } : {}), ...(to ? { lt: toDate(addDays(to, 1)) } : {}) };
    if (type && type !== 'All') where.action = { startsWith: type.toLowerCase() };
    return where;
  }
}
