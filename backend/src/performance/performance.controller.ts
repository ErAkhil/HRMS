import { Controller, Get, Post, Patch, Body, Param, UseGuards } from '@nestjs/common';
import { PerformanceService } from './performance.service';
import { ReviewsService } from './reviews.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreateGoalDto } from './dto/create-goal.dto';
import { UpdateGoalProgressDto } from './dto/update-goal-progress.dto';
import { CompleteReviewDto } from './dto/complete-review.dto';
import { CreateReviewCycleDto } from './dto/create-review-cycle.dto';
import { ScheduleSelfReviewDto } from './dto/schedule-self-review.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('performance')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class PerformanceController {
  constructor(private performance: PerformanceService, private reviews: ReviewsService) {}

  @Get('goals')
  getMyGoals(@CurrentUser() user: JwtPayload) {
    return this.performance.getMyGoals(user);
  }

  @Post('goals')
  createGoal(@Body() dto: CreateGoalDto, @CurrentUser() user: JwtPayload) {
    return this.performance.createGoal(dto, user);
  }

  @Patch('goals/:id/progress')
  updateGoalProgress(
    @Param('id') id: string,
    @Body() dto: UpdateGoalProgressDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.performance.updateGoalProgress(id, dto.progress, user);
  }

  @Post('reviews/self')
  scheduleSelfReview(
    @Body() dto: ScheduleSelfReviewDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.reviews.scheduleSelfReview(dto, user);
  }

  @Post('reviews')
  @Roles('HR_ADMIN', 'SUPER_ADMIN', 'MANAGER')
  createReviewCycle(@Body() dto: CreateReviewCycleDto, @CurrentUser() user: JwtPayload) {
    return this.reviews.createReviewCycle(dto, user);
  }

  @Get('reviews/me')
  getMyReviews(@CurrentUser() user: JwtPayload) {
    return this.reviews.getMyReviews(user);
  }

  @Get('reviews/org')
  @Roles('HR_ADMIN', 'SUPER_ADMIN', 'MANAGER')
  getOrgReviews(@CurrentUser() user: JwtPayload) {
    return this.reviews.getOrgReviews(user);
  }

  @Get('reviews/to-score')
  getReviewsToScore(@CurrentUser() user: JwtPayload) {
    return this.reviews.getReviewsToScore(user);
  }

  @Patch('reviews/:id/complete')
  completeReview(@Param('id') id: string, @Body() dto: CompleteReviewDto, @CurrentUser() user: JwtPayload) {
    return this.reviews.completeReview(id, dto, user);
  }

  @Get('reviews/employee/:id')
  getEmployeeReviews(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.reviews.getEmployeeReviews(id, user);
  }

  @Get('analytics')
  @MinPlan('PRO_PLUS')
  @Roles('HR_ADMIN', 'SUPER_ADMIN', 'MANAGER')
  getAnalytics(@CurrentUser() user: JwtPayload) {
    return this.performance.getAnalytics(user);
  }

  @Get('team-summary')
  @Roles('HR_ADMIN', 'SUPER_ADMIN', 'MANAGER')
  getTeamSummary(@CurrentUser() user: JwtPayload) {
    return this.performance.getTeamSummary(user);
  }
}
