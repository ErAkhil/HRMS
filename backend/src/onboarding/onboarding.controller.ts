import { Controller, Get, Post, Patch, Delete, Body, UseGuards, Param, ParseIntPipe, Req } from '@nestjs/common';
import type { Request } from 'express';
import { OnboardingService } from './onboarding.service';
import { OffboardingService } from './offboarding.service';
import { ExitChecklistService } from './exit-checklist.service';
import { LifecycleRemindersService } from './lifecycle-reminders.service';
import { ToggleRemindersDto } from './dto/toggle-reminders.dto';
import { ToggleOnboardingTaskDto } from './dto/toggle-onboarding-task.dto';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { extractIp } from '../common/utils/extract-ip';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateOnboardingDto } from './dto/create-onboarding.dto';
import { InitiateOffboardingDto } from './dto/initiate-offboarding.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('onboarding')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO_MAX')
export class OnboardingController {
  constructor(
    private readonly onboarding: OnboardingService,
    private readonly offboarding: OffboardingService,
    private readonly exits: ExitChecklistService,
    private readonly reminders: LifecycleRemindersService,
  ) {}

  @Get('reminders')
  @MinPlan('BASIC')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  reminderSettings(@CurrentUser() user: JwtPayload) {
    return this.reminders.settings(user.orgId);
  }

  // Turning reminders off is allowed on any plan; turning them on checks PRO MAX in the service.
  @Patch('reminders')
  @MinPlan('BASIC')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  toggleReminders(@Body() dto: ToggleRemindersDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.reminders.setEnabled(dto.enabled, user, extractIp(req));
  }

  @Post('reminders/run')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  runReminders(@CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.reminders.runNow(user, extractIp(req));
  }

  @Get('offboarding/stats')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  getOffboardingStats(@CurrentUser() user: JwtPayload) {
    return this.exits.getStats(user);
  }

  @Get('offboarding/active-employees')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  getActiveEmployees(@CurrentUser() user: JwtPayload) {
    return this.offboarding.getActiveEmployees(user);
  }

  @Get('offboarding')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  getOffboarding(@CurrentUser() user: JwtPayload) {
    return this.exits.getRecords(user);
  }

  @Post('offboarding')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  initiateOffboarding(
    @Body() dto: InitiateOffboardingDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.offboarding.initiateOffboarding(dto, user);
  }

  /** Withdraws a scheduled exit; the employee id is the record's id on this page. */
  @Delete('offboarding/:id')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  cancelOffboarding(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.offboarding.cancelOffboarding(id, user);
  }

  @Post('offboarding/:id/remind')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  sendReminder(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.reminders.remindExit(id, user);
  }

  @Patch('offboarding/:id/tasks/:taskId')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  toggleExitTask(
    @Param('id') id: string,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Body() dto: ToggleOnboardingTaskDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.exits.toggleTask(id, taskId, dto.done, user);
  }

  @Get()
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  getRecords(@CurrentUser() user: JwtPayload) {
    return this.onboarding.getRecords(user);
  }

  @Get('available-employees')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  getAvailableEmployees(@CurrentUser() user: JwtPayload) {
    return this.onboarding.getAvailableEmployees(user);
  }

  @Get('stats')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  getStats(@CurrentUser() user: JwtPayload) {
    return this.onboarding.getStats(user);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  start(@Body() dto: CreateOnboardingDto, @CurrentUser() user: JwtPayload) {
    return this.onboarding.start(dto, user);
  }

  @Patch(':id/tasks/:taskId')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  toggleTask(
    @Param('id') id: string,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Body() dto: ToggleOnboardingTaskDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.onboarding.toggleTask(id, taskId, dto.done, user);
  }
}
