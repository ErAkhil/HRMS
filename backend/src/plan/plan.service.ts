import { Injectable } from '@nestjs/common';
import type { Plan } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const PLAN_RANK: Record<Plan, number> = { BASIC: 0, PRO: 1, PRO_PLUS: 2, PRO_MAX: 3 };

// The plan in a JWT can be up to a token-lifetime stale; read the org's current plan instead,
// cached briefly so a downgrade takes effect within a minute.
const CACHE_MS = 60_000;

@Injectable()
export class PlanService {
  private readonly cache = new Map<string, { plan: Plan; until: number }>();

  constructor(private readonly prisma: PrismaService) {}

  async planOf(orgId: string): Promise<Plan> {
    const hit = this.cache.get(orgId);
    if (hit && hit.until > Date.now()) return hit.plan;
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, select: { plan: true } });
    const plan = org?.plan ?? 'BASIC';
    this.cache.set(orgId, { plan, until: Date.now() + CACHE_MS });
    return plan;
  }

  async hasPlan(orgId: string, min: Plan) {
    return PLAN_RANK[await this.planOf(orgId)] >= PLAN_RANK[min];
  }

  invalidate(orgId: string) {
    this.cache.delete(orgId);
  }
}
