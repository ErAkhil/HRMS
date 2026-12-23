import { Controller, Get, UseGuards } from '@nestjs/common';
import { AiContextService } from './ai-context.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('ai-context')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
export class AiContextController {
  constructor(private aiContext: AiContextService) {}

  @Get()
  @MinPlan('PRO_MAX')
  getContext(@CurrentUser() user: JwtPayload) {
    return this.aiContext.getContext(user);
  }

  // Open on every plan: the dashboard card shows the user's own figures, and its fallback would show wrong ones.
  @Get('insights')
  getInsights(@CurrentUser() user: JwtPayload) {
    return this.aiContext.getInsights(user);
  }
}
