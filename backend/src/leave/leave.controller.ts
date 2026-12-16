import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards, HttpCode, HttpStatus, ParseIntPipe, DefaultValuePipe } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { LeaveService } from './leave.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApplyLeaveDto, DecideLeaveDto, PreviewLeaveDto } from './dto/apply-leave.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('leave')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LeaveController {
  constructor(private leave: LeaveService) {}

  @Get('balances')
  getMyBalances(@CurrentUser() user: JwtPayload, @Query('year', new DefaultValuePipe(0), ParseIntPipe) year: number) {
    return this.leave.getMyBalances(user, year >= 2000 && year <= 2100 ? year : undefined);
  }

  @Get('requests')
  getRequests(
    @CurrentUser() user: JwtPayload,
    @Query('status') status?: string,
    @Query('scope') scope?: string,
  ) {
    return this.leave.getRequests(user, status, scope === 'mine' || scope === 'approvals' ? scope : undefined);
  }

  @Get('summary')
  getSummary(@CurrentUser() user: JwtPayload) {
    return this.leave.getSummary(user);
  }

  // Called as the user edits the form, so it gets more headroom than other writes.
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  preview(@Body() dto: PreviewLeaveDto, @CurrentUser() user: JwtPayload) {
    return this.leave.preview(dto, user);
  }

  @Post('requests')
  applyLeave(@Body() dto: ApplyLeaveDto, @CurrentUser() user: JwtPayload) {
    return this.leave.applyLeave(dto, user);
  }

  @Patch('requests/:id/approve')
  approveLeave(@Param('id') id: string, @Body() dto: DecideLeaveDto, @CurrentUser() user: JwtPayload) {
    return this.leave.approveLeave(id, user, dto.note);
  }

  @Patch('requests/:id/reject')
  rejectLeave(@Param('id') id: string, @Body() dto: DecideLeaveDto, @CurrentUser() user: JwtPayload) {
    return this.leave.rejectLeave(id, user, dto.note);
  }

  @Patch('requests/:id/cancel')
  cancelLeave(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.leave.cancelLeave(id, user);
  }
}
