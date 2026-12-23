import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { SeatLimitService } from './seat-limit.service';

// No PlanGuard: every plan needs to see its own limits and trial.
@Controller('plan')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('HR_ADMIN', 'SUPER_ADMIN')
export class PlanController {
  constructor(private readonly seats: SeatLimitService) {}

  @Get('seats')
  getSeats(@CurrentUser() user: JwtPayload) {
    return this.seats.overview(user.orgId);
  }
}
