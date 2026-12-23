import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JobRunner } from '../jobs/job-runner.service';
import { PlanService } from '../plan/plan.service';
import type { ActivityQueryDto } from './dto/activity-query.dto';
import { isDayKey } from '../leave/leave-dates';

const KEEP_DAYS = 400;
const PAGE_SIZE = 100;

export type ActivityEntry = { orgId: string | null; userId: string | null; email: string; method: string; path: string; status: number; ipAddress: string };

/** Turns "POST /api/v1/leave/requests/:id/approve" into action "POST /leave/requests/:id/approve" and area "leave". */
export function describeRoute(method: string, path: string) {
  const route = path.replace(/^\/api\/v\d+/, '') || '/';
  return { action: `${method} ${route}`, area: route.split('/')[1] || 'other' };
}

@Injectable()
export class ActivityLogService {
  private readonly logger = new Logger(ActivityLogService.name);

  constructor(private readonly prisma: PrismaService, private readonly plans: PlanService, private readonly jobs: JobRunner) {}

  /** Never throws: a failed log write must not affect the request it describes. */
  async record(e: ActivityEntry) {
    try {
      let { orgId, userId } = e;
      if (!orgId) {
        const user = await this.prisma.user.findUnique({ where: { email: e.email.toLowerCase() }, select: { id: true, orgId: true } });
        // Attempts on unknown emails belong to no org, so no one could ever see them.
        if (!user) return;
        orgId = user.orgId;
        userId = user.id;
      }
      if (!(await this.plans.hasPlan(orgId, 'PRO_PLUS'))) return;
      await this.prisma.activityLog.create({
        data: { orgId, userId, email: e.email.toLowerCase(), ...describeRoute(e.method, e.path), status: e.status, ipAddress: e.ipAddress },
      });
    } catch (err) {
      this.logger.warn(`Activity log write failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  @Cron('40 2 * * *')
  async scheduledPrune() {
    await this.jobs.run('activity-log-prune', 12 * 60, () => this.prune());
  }

  async prune() {
    const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000);
    const { count } = await this.prisma.activityLog.deleteMany({ where: { at: { lt: cutoff } } });
    if (count) this.logger.log(`Pruned ${count} activity log row(s) older than ${KEEP_DAYS} days`);
  }

  async list(orgId: string, q: ActivityQueryDto) {
    if ((q.from && !isDayKey(q.from)) || (q.to && !isDayKey(q.to))) throw new BadRequestException('Choose valid dates');
    const page = Math.max(1, q.page ?? 1);
    const where: Prisma.ActivityLogWhereInput = {
      orgId,
      ...(q.userId && { userId: q.userId }),
      ...(q.area && { area: q.area }),
      ...(q.outcome === 'failed' && { status: { gte: 400 } }),
      ...(q.outcome === 'ok' && { status: { lt: 400 } }),
      ...((q.from || q.to) && { at: { ...(q.from && { gte: new Date(`${q.from}T00:00:00.000Z`) }), ...(q.to && { lt: new Date(new Date(`${q.to}T00:00:00.000Z`).getTime() + 86_400_000) }) } }),
    };
    const [rows, total, areas, users] = await Promise.all([
      this.prisma.activityLog.findMany({ where, orderBy: { at: 'desc' }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.activityLog.count({ where }),
      this.prisma.activityLog.findMany({ where: { orgId }, distinct: ['area'], select: { area: true }, orderBy: { area: 'asc' } }),
      this.prisma.user.findMany({ where: { orgId }, select: { id: true, email: true, employee: { select: { firstName: true, lastName: true } } } }),
    ]);
    const names = new Map(users.map((u) => [u.id, u.employee ? `${u.employee.firstName} ${u.employee.lastName}` : u.email]));
    return {
      rows: rows.map((r) => ({ id: r.id, at: r.at.toISOString(), user: (r.userId && names.get(r.userId)) || r.email, email: r.email, action: r.action, area: r.area, status: r.status, ipAddress: r.ipAddress })),
      total,
      page,
      pageSize: PAGE_SIZE,
      areas: areas.map((a) => a.area),
      users: [...names].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }
}
