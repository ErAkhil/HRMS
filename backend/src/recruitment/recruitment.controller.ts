import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import { RecruitmentService } from './recruitment.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AddCandidateDto } from './dto/add-candidate.dto';
import { CreateJobDto } from './dto/create-job.dto';
import { ListCandidatesDto } from './dto/list-candidates.dto';
import { UpdateJobDto } from './dto/update-job.dto';
import { UpdateStageDto } from './dto/update-stage.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('recruitment')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO_PLUS')
@Roles('HR_ADMIN', 'SUPER_ADMIN')
export class RecruitmentController {
  constructor(private recruitment: RecruitmentService) {}

  @Get('jobs')
  getJobPostings(@CurrentUser() user: JwtPayload) {
    return this.recruitment.getJobPostings(user);
  }

  @Post('jobs')
  createJob(@Body() dto: CreateJobDto, @CurrentUser() user: JwtPayload) {
    return this.recruitment.createJob(dto, user);
  }

  @Patch('jobs/:id')
  updateJob(@Param('id') id: string, @Body() dto: UpdateJobDto, @CurrentUser() user: JwtPayload) {
    return this.recruitment.updateJob(id, dto, user);
  }

  @Get('candidates')
  getCandidates(@CurrentUser() user: JwtPayload, @Query() query: ListCandidatesDto) {
    return this.recruitment.getCandidates(user, query);
  }

  @Get('board')
  getBoard(@CurrentUser() user: JwtPayload) {
    return this.recruitment.getBoard(user);
  }

  @Post('candidates')
  addCandidate(@Body() dto: AddCandidateDto, @CurrentUser() user: JwtPayload) {
    return this.recruitment.addCandidate(dto, user);
  }

  @Patch('candidates/:id/stage')
  updateStage(
    @Param('id') id: string,
    @Body() dto: UpdateStageDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.recruitment.updateStage(id, dto.stage, user);
  }
}
