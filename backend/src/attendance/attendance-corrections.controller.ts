import { Body, Controller, Get, HttpCode, Param, ParseEnumPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { CorrectionStatus } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { AttendanceCorrectionsService } from './attendance-corrections.service';
import { AttendanceReviewService } from './attendance-review.service';
import { CreateCorrectionDto, DecideCorrectionDto, OnDutyDto } from './dto/correction.dto';

@Controller('attendance')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
export class AttendanceCorrectionsController {
  constructor(private readonly corrections: AttendanceCorrectionsService, private readonly review: AttendanceReviewService) {}

  @Get('corrections')
  @MinPlan('PRO')
  list(
    @CurrentUser() user: JwtPayload,
    @Query('scope', new ParseEnumPipe(['mine', 'team'], { optional: true })) scope?: 'mine' | 'team',
    @Query('status', new ParseEnumPipe(CorrectionStatus, { optional: true })) status?: CorrectionStatus,
  ) {
    return this.corrections.list(user, scope ?? 'mine', status);
  }

  @Post('corrections')
  @MinPlan('PRO')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  create(@Body() dto: CreateCorrectionDto, @CurrentUser() user: JwtPayload) {
    return this.corrections.create(user, dto);
  }

  @Post('corrections/:id/approve')
  @HttpCode(200)
  @MinPlan('PRO')
  @Roles('MANAGER', 'HR_ADMIN', 'SUPER_ADMIN')
  approve(@Param('id') id: string, @Body() dto: DecideCorrectionDto, @CurrentUser() user: JwtPayload) {
    return this.corrections.decide(id, true, dto.note, user);
  }

  @Post('corrections/:id/reject')
  @HttpCode(200)
  @MinPlan('PRO')
  @Roles('MANAGER', 'HR_ADMIN', 'SUPER_ADMIN')
  reject(@Param('id') id: string, @Body() dto: DecideCorrectionDto, @CurrentUser() user: JwtPayload) {
    return this.corrections.decide(id, false, dto.note, user);
  }

  @Post('corrections/:id/cancel')
  @HttpCode(200)
  @MinPlan('PRO')
  cancel(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.corrections.cancel(id, user);
  }

  @Get('absences')
  absences(@CurrentUser() user: JwtPayload, @Query('mine') mine?: string) {
    return this.review.absences(user, mine === 'true');
  }

  @Post('on-duty')
  @HttpCode(200)
  @MinPlan('PRO')
  @Roles('MANAGER', 'HR_ADMIN', 'SUPER_ADMIN')
  onDuty(@Body() dto: OnDutyDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.review.markOnDuty(dto, user, extractIp(req));
  }
}
