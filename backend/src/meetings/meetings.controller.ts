import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { MeetingsService } from './meetings.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateMeetingDto } from './dto/create-meeting.dto';
import { CountMeetingsDto, ListMeetingsDto } from './dto/list-meetings.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('meetings')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO_MAX')
export class MeetingsController {
  constructor(private meetings: MeetingsService) {}

  @Get()
  getMeetings(@Query() query: ListMeetingsDto, @CurrentUser() user: JwtPayload) {
    return this.meetings.getMeetings(user, query);
  }

  @Get('count')
  countMeetings(@Query() query: CountMeetingsDto, @CurrentUser() user: JwtPayload) {
    return this.meetings.countMeetings(user, query);
  }

  @Get('employees')
  getMeetingEmployees(@CurrentUser() user: JwtPayload) {
    return this.meetings.getMeetingEmployees(user);
  }

  @Post()
  createMeeting(@Body() dto: CreateMeetingDto, @CurrentUser() user: JwtPayload) {
    return this.meetings.createMeeting(dto, user);
  }
}
