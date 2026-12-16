import { Body, Controller, Delete, Get, Param, ParseEnumPipe, Patch, Post, Put, Query, Req, UseGuards, DefaultValuePipe, ParseIntPipe } from '@nestjs/common';
import type { Request } from 'express';
import { LeaveType } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { LeaveSettingsService } from './leave-settings.service';
import { HolidaysService } from './holidays.service';
import { UpdateLeavePolicyDto, UpdateLeaveWindowDto } from './dto/update-leave-policy.dto';
import { CreateHolidayDto, UpdateHolidayDto } from './dto/holiday.dto';

@Controller('leave')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LeaveSettingsController {
  constructor(private readonly settings: LeaveSettingsService, private readonly holidays: HolidaysService) {}

  // Everyone needs the active types and their rules to fill in the request form.
  @Get('policies')
  policies(@CurrentUser() user: JwtPayload) {
    return this.settings.overview(user.orgId);
  }

  @Put('policies/:type')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  updatePolicy(
    @Param('type', new ParseEnumPipe(LeaveType)) type: LeaveType,
    @Body() dto: UpdateLeavePolicyDto,
    @CurrentUser() user: JwtPayload,
    @Req() req: Request,
  ) {
    return this.settings.updatePolicy(type, dto, user, extractIp(req));
  }

  @Patch('window')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  updateWindow(@Body() dto: UpdateLeaveWindowDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.settings.updateWindow(dto, user, extractIp(req));
  }

  @Get('holidays')
  listHolidays(@CurrentUser() user: JwtPayload, @Query('year', new DefaultValuePipe(0), ParseIntPipe) year: number) {
    return this.holidays.list(user.orgId, year >= 2000 && year <= 2100 ? year : new Date().getUTCFullYear());
  }

  @Post('holidays')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  createHoliday(@Body() dto: CreateHolidayDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.holidays.create(dto, user, extractIp(req));
  }

  @Patch('holidays/:id')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  updateHoliday(@Param('id') id: string, @Body() dto: UpdateHolidayDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.holidays.update(id, dto, user, extractIp(req));
  }

  @Delete('holidays/:id')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  removeHoliday(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.holidays.remove(id, user, extractIp(req));
  }
}
