import { Controller, Get, Post, Patch, Body, Query, UseGuards } from '@nestjs/common';
import { AttendanceService } from './attendance.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UpdateAttendanceStatusDto } from './dto/update-status.dto';
import { CheckLocationDto } from './dto/check-location.dto';
import { AttendanceSummaryQueryDto } from './dto/attendance-summary-query.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('attendance')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get('today')
  getTodayAttendance(@CurrentUser() user: JwtPayload) {
    return this.attendance.getTodayAttendance(user);
  }

  @Get('stats')
  getStats(@CurrentUser() user: JwtPayload) {
    return this.attendance.getStats(user);
  }

  @Get('heatmap')
  getHeatmap(@Query() query: AttendanceSummaryQueryDto, @CurrentUser() user: JwtPayload) {
    return this.attendance.getMonthlyHeatmap(query.month, query.year, user);
  }

  @Get('dept-report')
  getDeptReport(@Query() query: AttendanceSummaryQueryDto, @CurrentUser() user: JwtPayload) {
    return this.attendance.getDeptReport(query.month, query.year, user);
  }

  @Get('me/status')
  getMyStatus(@CurrentUser() user: JwtPayload) {
    return this.attendance.getMyTodayStatus(user);
  }

  @Get('summary')
  getSummary(@Query() query: AttendanceSummaryQueryDto, @CurrentUser() user: JwtPayload) {
    return this.attendance.getSummary(query.month, query.year, user);
  }

  @Post('check-in')
  checkIn(@CurrentUser() user: JwtPayload, @Body() dto: CheckLocationDto) {
    return this.attendance.checkIn(user, dto.latitude, dto.longitude);
  }

  @Post('check-out')
  checkOut(@CurrentUser() user: JwtPayload, @Body() dto: CheckLocationDto) {
    return this.attendance.checkOut(user, dto.latitude, dto.longitude);
  }

  @Post('backfill-location')
  backfillLocation(@CurrentUser() user: JwtPayload, @Body() dto: CheckLocationDto) {
    return this.attendance.backfillLocation(user, dto.latitude, dto.longitude);
  }

  @Patch('status')
  @Roles('HR_ADMIN', 'SUPER_ADMIN', 'MANAGER')
  updateStatus(@Body() dto: UpdateAttendanceStatusDto, @CurrentUser() user: JwtPayload) {
    return this.attendance.updateStatus(dto.employeeId, dto.date, dto.status, user.orgId);
  }

  @Post('mark-absent-no-shows')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  markAbsentForNoShows(@CurrentUser() user: JwtPayload) {
    return this.attendance.markAbsentForNoShows(user);
  }
}
