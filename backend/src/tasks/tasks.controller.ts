import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { TasksService } from './tasks.service';
import { ProjectsService } from './projects.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreateTaskDto } from './dto/create-task.dto';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateTaskStatusDto } from './dto/update-task-status.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('tasks')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class TasksController {
  constructor(private tasks: TasksService, private projects: ProjectsService) {}

  @Get('my')
  getMyTasks(@CurrentUser() user: JwtPayload) {
    return this.tasks.getMyTasks(user);
  }

  @Get()
  getOrgTasks(@CurrentUser() user: JwtPayload) {
    return this.tasks.getOrgTasks(user);
  }

  @Get('projects')
  getProjects(@CurrentUser() user: JwtPayload) {
    return this.projects.getProjects(user);
  }

  @Get('assignees')
  getAssignees(@CurrentUser() user: JwtPayload) {
    return this.tasks.getAssignees(user);
  }

  @Get('workload')
  getTeamWorkload(@CurrentUser() user: JwtPayload) {
    return this.tasks.getTeamWorkload(user);
  }

  @Get('summary')
  getSummary(@CurrentUser() user: JwtPayload) {
    return this.tasks.getSummary(user);
  }

  @Post()
  createTask(@Body() dto: CreateTaskDto, @CurrentUser() user: JwtPayload) {
    return this.tasks.createTask(dto, user);
  }

  @Patch(':id')
  updateTask(
    @Param('id') id: string,
    @Body() body: UpdateTaskDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.tasks.updateTask(id, body, user);
  }

  @Delete(':id')
  deleteTask(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.tasks.deleteTask(id, user);
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateTaskStatusDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.tasks.updateTaskStatus(id, dto.status, user);
  }

  @Post('projects')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  createProject(@Body() dto: CreateProjectDto, @CurrentUser() user: JwtPayload) {
    return this.projects.createProject(dto, user);
  }

  @Patch('projects/:id')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  updateProject(@Param('id') id: string, @Body() dto: UpdateProjectDto, @CurrentUser() user: JwtPayload) {
    return this.projects.updateProject(id, dto, user);
  }

  @Delete('projects/:id')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  deleteProject(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.projects.deleteProject(id, user);
  }
}
