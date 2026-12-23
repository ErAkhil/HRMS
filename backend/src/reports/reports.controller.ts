import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CalendarQueryDto } from './dto/calendar-query.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('reports')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
export class ReportsController {
  constructor(private reports: ReportsService) {}

  @Get()
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  @MinPlan('PRO_PLUS')
  getReportsData(@CurrentUser() user: JwtPayload) {
    return this.reports.getReportsData(user);
  }

  @Get('analytics')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  @MinPlan('PRO_PLUS')
  getAnalytics(@CurrentUser() user: JwtPayload) {
    return this.reports.getAnalytics(user);
  }

  // Both calendars feed pages on every plan and role; the service limits what each user sees.
  @Get('leave-calendar')
  getLeaveCalendar(@Query() dto: CalendarQueryDto, @CurrentUser() user: JwtPayload) {
    return this.reports.getLeaveCalendar(dto.month, dto.year, user);
  }

  @Get('calendar')
  getCalendarData(@Query() dto: CalendarQueryDto, @CurrentUser() user: JwtPayload) {
    return this.reports.getCalendarData(dto.month, dto.year, user);
  }
}
