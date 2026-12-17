import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { ActivityLogService } from './activity-log.service';
import { ActivityQueryDto } from './dto/activity-query.dto';

@Controller('activity')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@Roles('HR_ADMIN', 'SUPER_ADMIN')
@MinPlan('PRO_PLUS')
export class ActivityController {
  constructor(private readonly activity: ActivityLogService) {}

  @Get()
  list(@Query() q: ActivityQueryDto, @CurrentUser() user: JwtPayload) {
    return this.activity.list(user.orgId, q);
  }
}
