import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { TimesheetsService } from './timesheets.service';
import { TimesheetApprovalsService } from './timesheet-approvals.service';
import { SaveWeekDto, SubmitWeekDto, WeekQueryDto } from './dto/week.dto';
import { CreateEntryDto, UpdateEntryDto } from './dto/entry.dto';
import { ApprovalsQueryDto, DecideDto, ReportQueryDto } from './dto/approvals.dto';

@Controller('timesheets')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class TimesheetsController {
  constructor(private readonly timesheets: TimesheetsService, private readonly approvals: TimesheetApprovalsService) {}

  @Get('me')
  myWeek(@Query() query: WeekQueryDto, @CurrentUser() user: JwtPayload) {
    return this.timesheets.myWeek(user, query.week);
  }

  @Put('me')
  saveWeek(@Body() dto: SaveWeekDto, @CurrentUser() user: JwtPayload) {
    return this.timesheets.saveWeek(user, dto);
  }

  @Post('me/submit')
  submit(@Body() dto: SubmitWeekDto, @CurrentUser() user: JwtPayload) {
    return this.timesheets.submit(user, dto.week);
  }

  @Get('options')
  options(@CurrentUser() user: JwtPayload) {
    return this.timesheets.options(user);
  }

  @Post('entries')
  addEntry(@Body() dto: CreateEntryDto, @CurrentUser() user: JwtPayload) {
    return this.timesheets.addEntry(user, dto);
  }

  @Patch('entries/:id')
  updateEntry(@Param('id') id: string, @Body() dto: UpdateEntryDto, @CurrentUser() user: JwtPayload) {
    return this.timesheets.updateEntry(user, id, dto);
  }

  @Delete('entries/:id')
  deleteEntry(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.timesheets.deleteEntry(user, id);
  }

  @Get('approvals')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  list(@Query() query: ApprovalsQueryDto, @CurrentUser() user: JwtPayload) {
    return this.approvals.list(user, query);
  }

  @Get('report')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  report(@Query() query: ReportQueryDto, @CurrentUser() user: JwtPayload) {
    return this.approvals.report(user, query);
  }

  @Get(':id')
  view(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.approvals.view(user, id);
  }

  @Patch(':id/approve')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  approve(@Param('id') id: string, @Body() dto: DecideDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.approvals.approve(user, id, dto.note, extractIp(req));
  }

  @Patch(':id/reject')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  reject(@Param('id') id: string, @Body() dto: DecideDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.approvals.reject(user, id, dto.note, extractIp(req));
  }
}
