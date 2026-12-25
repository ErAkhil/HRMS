import { Controller, Get, Post, Patch, Body, Param, UseGuards } from '@nestjs/common';
import { LearningService } from './learning.service';
import { CoursesService } from './courses.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreateCourseDto, UpdateCourseDto } from './dto/course.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { EnrollDto } from './dto/enroll.dto';
import { UpdateProgressDto } from './dto/update-progress.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('learning')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO_PLUS')
export class LearningController {
  constructor(private learning: LearningService, private courses: CoursesService) {}

  @Get()
  getLearningData(@CurrentUser() user: JwtPayload) {
    return this.learning.getLearningData(user);
  }

  @Get('stats')
  getOrgStats(@CurrentUser() user: JwtPayload) {
    return this.learning.getOrgStats(user);
  }

  @Post('courses')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  createCourse(@Body() dto: CreateCourseDto, @CurrentUser() user: JwtPayload) {
    return this.courses.create(dto, user);
  }

  @Patch('courses/:id')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  updateCourse(@Param('id') id: string, @Body() dto: UpdateCourseDto, @CurrentUser() user: JwtPayload) {
    return this.courses.update(id, dto, user);
  }

  @Post('enroll')
  enroll(@Body() dto: EnrollDto, @CurrentUser() user: JwtPayload) {
    return this.learning.enroll(dto.courseId, user);
  }

  @Patch('progress/:id')
  updateProgress(
    @Param('id') id: string,
    @Body() dto: UpdateProgressDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.learning.updateProgress(id, dto.progress, user);
  }
}
