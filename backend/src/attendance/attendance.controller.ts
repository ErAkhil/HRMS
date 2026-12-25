import { Controller, Get, Post, Patch, Body, Query, UseGuards, HttpCode, Req } from '@nestjs/common';
import type { Request } from 'express';
import { extractIp } from '../common/utils/extract-ip';
import { AttendanceService } from './attendance.service';
import { AttendanceClockService } from './attendance-clock.service';
import { AttendanceDayService } from './attendance-day.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UpdateAttendanceStatusDto } from './dto/update-status.dto';
import { BackfillLocationDto, CheckLocationDto } from './dto/check-location.dto';
import { AttendanceSummaryQueryDto } from './dto/attendance-summary-query.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('attendance')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AttendanceController {
  constructor(
    private readonly attendance: AttendanceService,
    private readonly clock: AttendanceClockService,
    private readonly days: AttendanceDayService,
  ) {}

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

  @Get('me/today')
  getMyToday(@CurrentUser() user: JwtPayload) {
    return this.clock.myToday(user);
  }

  @Get('summary')
  getSummary(@Query() query: AttendanceSummaryQueryDto, @CurrentUser() user: JwtPayload) {
    return this.attendance.getSummary(query.month, query.year, user);
  }

  @Post('check-in')
  checkIn(@CurrentUser() user: JwtPayload, @Body() dto: CheckLocationDto) {
    return this.clock.checkIn(user, dto);
  }

  @Post('check-out')
  checkOut(@CurrentUser() user: JwtPayload, @Body() dto: CheckLocationDto) {
    return this.clock.checkOut(user, dto);
  }

  @Post('break/start')
  @HttpCode(200)
  startBreak(@CurrentUser() user: JwtPayload) {
    return this.clock.startBreak(user);
  }

  @Post('break/end')
  @HttpCode(200)
  endBreak(@CurrentUser() user: JwtPayload) {
    return this.clock.endBreak(user);
  }

  @Post('backfill-location')
  backfillLocation(@CurrentUser() user: JwtPayload, @Body() dto: BackfillLocationDto) {
    return this.clock.backfillLocation(user, dto.latitude, dto.longitude);
  }

  @Patch('status')
  @Roles('HR_ADMIN', 'SUPER_ADMIN', 'MANAGER')
  updateStatus(@Body() dto: UpdateAttendanceStatusDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.attendance.updateStatus(dto.employeeId, dto.date, dto.status, user, extractIp(req));
  }

  /** Runs the day-end job for this org now: closes forgotten sessions and settles past days. */
  @Post('mark-absent-no-shows')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  runDayEnd(@CurrentUser() user: JwtPayload) {
    return this.days.runOrg(user.orgId);
  }
}
