import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { PageQueryDto } from '../common/dto/page-query.dto';
import { KudosService } from './kudos.service';
import { GiveKudosDto, LeaderboardQueryDto } from './dto/recognition.dto';

@Controller('recognition')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class RecognitionController {
  constructor(private readonly kudos: KudosService) {}

  @Get('kudos')
  feed(@Query() query: PageQueryDto, @CurrentUser() user: JwtPayload) {
    return this.kudos.feed(query, user);
  }

  @Post('kudos')
  give(@Body() dto: GiveKudosDto, @CurrentUser() user: JwtPayload) {
    return this.kudos.give(dto, user);
  }

  @Get('leaderboard')
  leaderboard(@Query() query: LeaderboardQueryDto, @CurrentUser() user: JwtPayload) {
    return this.kudos.leaderboard(query, user);
  }
}
