import { Body, Controller, DefaultValuePipe, Delete, Get, Param, ParseIntPipe, Patch, Post, Put, Query, Req, UseGuards, BadRequestException } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { WorkScheduleService } from './work-schedule.service';
import { CompOffService } from './comp-off.service';
import { PayrollExportService } from './payroll-export.service';
import { AssignScheduleBodyDto, CreateWorkScheduleDto } from './dto/work-schedule.dto';
import { UpdateAttendanceSettingsDto } from './dto/attendance-settings.dto';

@Controller('attendance')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
export class AttendanceSetupController {
  constructor(
    private readonly schedules: WorkScheduleService,
    private readonly compOffs: CompOffService,
    private readonly payroll: PayrollExportService,
  ) {}

  @Get('payroll-export')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @MinPlan('PRO_PLUS')
  payrollExport(
    @Query('month', new DefaultValuePipe(0), ParseIntPipe) month: number,
    @Query('year', new DefaultValuePipe(0), ParseIntPipe) year: number,
    @CurrentUser() user: JwtPayload,
    @Req() req: Request,
  ) {
    if (month < 1 || month > 12 || year < 2000 || year > 2100) throw new BadRequestException('Choose a valid month and year');
    return this.payroll.monthly(month, year, user, extractIp(req));
  }

  @Get('settings')
  settings(@CurrentUser() user: JwtPayload) {
    return this.schedules.settings(user.orgId);
  }

  @Patch('settings')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  updateSettings(@Body() dto: UpdateAttendanceSettingsDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.schedules.updateSettings(dto, user, extractIp(req));
  }

  @Get('schedules')
  listSchedules(@CurrentUser() user: JwtPayload) {
    return this.schedules.list(user.orgId);
  }

  @Get('schedules/employees')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  scheduleEmployees(@CurrentUser() user: JwtPayload) {
    return this.schedules.employees(user.orgId);
  }

  @Post('schedules')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  createSchedule(@Body() dto: CreateWorkScheduleDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.schedules.save(dto, user, extractIp(req));
  }

  @Post('schedules/assign')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  assignSchedule(@Body() dto: AssignScheduleBodyDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.schedules.assign(dto.scheduleId ?? null, dto.employeeIds, user, extractIp(req));
  }

  @Put('schedules/:id')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  updateSchedule(@Param('id') id: string, @Body() dto: CreateWorkScheduleDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.schedules.save(dto, user, extractIp(req), id);
  }

  @Delete('schedules/:id')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  deleteSchedule(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.schedules.remove(id, user, extractIp(req));
  }

  @Get('comp-offs')
  @MinPlan('PRO')
  listCompOffs(@CurrentUser() user: JwtPayload, @Query('employeeId') employeeId?: string) {
    return this.compOffs.list(user, employeeId || undefined);
  }

  @Post('comp-offs/:id/revoke')
  @MinPlan('PRO')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  revokeCompOff(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.compOffs.setRevoked(id, true, user, extractIp(req));
  }

  @Post('comp-offs/:id/restore')
  @MinPlan('PRO')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  restoreCompOff(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.compOffs.setRevoked(id, false, user, extractIp(req));
  }
}
