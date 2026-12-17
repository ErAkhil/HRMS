import { Body, Controller, Get, HttpCode, Param, ParseEnumPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { MinPlan, PlanGuard } from '../../plan/plan.guard';
import { extractIp } from '../../common/utils/extract-ip';
import type { JwtPayload } from '../../auth/types/jwt-payload.type';
import { IdleService } from './idle.service';
import { IdleAdminService } from './idle-admin.service';
import { IdleAlertsService } from './idle-alerts.service';
import { HeartbeatDto, IdleAnswerDto, IdleExemptDto, IdleSettingsDto, IdleSpanDto } from './dto/idle.dto';

@Controller('attendance')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO_MAX')
export class IdleController {
  constructor(private readonly idle: IdleService, private readonly admin: IdleAdminService, private readonly alerts: IdleAlertsService) {}

  @Get('idle/config')
  config(@CurrentUser() user: JwtPayload) {
    return this.idle.config(user);
  }

  @Post('idle/notice')
  @HttpCode(200)
  acknowledge(@CurrentUser() user: JwtPayload) {
    return this.idle.acknowledge(user);
  }

  // The mode is validated for the client's sake but not stored: both modes report gaps the same way.
  @Post('heartbeat')
  @HttpCode(200)
  heartbeat(@Body() _dto: HeartbeatDto, @CurrentUser() user: JwtPayload) {
    return this.idle.heartbeat(user);
  }

  @Post('idle/check')
  @HttpCode(200)
  check(@Body() dto: IdleSpanDto, @CurrentUser() user: JwtPayload) {
    return this.idle.check(user, dto);
  }

  @Post('idle')
  answer(@Body() dto: IdleAnswerDto, @CurrentUser() user: JwtPayload) {
    return this.idle.answer(user, dto);
  }

  @Get('idle/mine')
  mine(@CurrentUser() user: JwtPayload, @Query('date') date?: string) {
    return this.idle.mine(user, date);
  }

  @Get('idle/team')
  @Roles('MANAGER', 'HR_ADMIN', 'SUPER_ADMIN')
  team(@CurrentUser() user: JwtPayload, @Query('date') date?: string) {
    return this.admin.team(user, date);
  }

  @Patch('idle/settings')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  settings(@Body() dto: IdleSettingsDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.admin.updateSettings(dto, user, extractIp(req));
  }

  @Patch('idle/exempt')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  exempt(@Body() dto: IdleExemptDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.admin.setExempt(dto, user, extractIp(req));
  }

  @Get('idle/employees')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  employees(@CurrentUser() user: JwtPayload) {
    return this.admin.employees(user.orgId);
  }

  @Get('idle/alerts')
  @Roles('MANAGER', 'HR_ADMIN', 'SUPER_ADMIN')
  listAlerts(@CurrentUser() user: JwtPayload, @Query('status', new ParseEnumPipe(['open', 'all'], { optional: true })) status?: 'open' | 'all') {
    return this.alerts.list(user, status ?? 'open');
  }

  @Post('idle/alerts/:id/resolve')
  @HttpCode(200)
  @Roles('MANAGER', 'HR_ADMIN', 'SUPER_ADMIN')
  resolve(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.alerts.resolve(id, user);
  }
}
