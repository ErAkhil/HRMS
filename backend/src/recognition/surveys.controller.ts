import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { PageQueryDto } from '../common/dto/page-query.dto';
import { PulseService } from './pulse.service';
import { CreateSurveyDto, RespondDto } from './dto/recognition.dto';

@Controller('surveys')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class SurveysController {
  constructor(private readonly pulse: PulseService) {}

  @Get()
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  list(@Query() query: PageQueryDto, @CurrentUser() user: JwtPayload) {
    return this.pulse.list(query, user);
  }

  @Get('open')
  open(@Query() query: PageQueryDto, @CurrentUser() user: JwtPayload) {
    return this.pulse.open(query, user);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  create(@Body() dto: CreateSurveyDto, @CurrentUser() user: JwtPayload) {
    return this.pulse.create(dto, user);
  }

  @Post(':id/respond')
  respond(@Param('id') id: string, @Body() dto: RespondDto, @CurrentUser() user: JwtPayload) {
    return this.pulse.respond(id, dto, user);
  }

  @Post(':id/close')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  close(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.pulse.close(id, user);
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.pulse.remove(id, user);
  }

  @Get(':id/results')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  results(@Param('id') id: string, @Query() query: PageQueryDto, @CurrentUser() user: JwtPayload) {
    return this.pulse.results(id, query, user);
  }
}
