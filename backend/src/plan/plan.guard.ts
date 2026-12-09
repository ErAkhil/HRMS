import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Plan } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { PlanService } from './plan.service';

export const MIN_PLAN_KEY = 'minPlan';

/** Use together with `@UseGuards(JwtAuthGuard, …, PlanGuard)` so the user is resolved first. */
export const MinPlan = (plan: Plan) => SetMetadata(MIN_PLAN_KEY, plan);

@Injectable()
export class PlanGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly plans: PlanService) {}

  async canActivate(ctx: ExecutionContext) {
    const min = this.reflector.getAllAndOverride<Plan | undefined>(MIN_PLAN_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (!min) return true;
    const user = ctx.switchToHttp().getRequest<{ user?: JwtPayload }>().user;
    if (!user) throw new UnauthorizedException();
    if (await this.plans.hasPlan(user.orgId, min)) return true;
    throw new ForbiddenException({ message: `This feature requires the ${min.replace('_', ' ')} plan or higher`, code: 'PLAN_REQUIRED', requiredPlan: min });
  }
}
