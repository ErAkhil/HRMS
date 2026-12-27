import {
  Controller, Get, Post, Patch, Body, Param, Query, Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { EmployeesService } from './employees.service';
import { EmployeeManagersService } from './employee-managers.service';
import { EmployeeAccountsService } from './employee-accounts.service';
import { SalaryHistoryService } from './salary-history.service';
import { DeactivateEmployeeDto } from './dto/deactivate-employee.dto';
import { extractIp } from '../common/utils/extract-ip';
import { AssignManagerDto } from './dto/assign-manager.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { ListEmployeesDto } from './dto/list-employees.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('employees')
@UseGuards(JwtAuthGuard, RolesGuard)
export class EmployeesController {
  constructor(
    private employees: EmployeesService,
    private managers: EmployeeManagersService,
    private accounts: EmployeeAccountsService,
    private salaries: SalaryHistoryService,
  ) {}

  @Get()
  findAll(@Query() query: ListEmployeesDto, @CurrentUser() user: JwtPayload) {
    return this.employees.findAll(user, query);
  }

  @Get('overview')
  getOverview(@CurrentUser() user: JwtPayload) {
    return this.employees.getOverview(user);
  }

  @Get('me/profile')
  getMyProfile(@CurrentUser() user: JwtPayload) {
    return this.employees.getMyProfile(user);
  }

  @Get('departments')
  getDepartments(@CurrentUser() user: JwtPayload) {
    return this.employees.getDepartments(user);
  }

  @Get('org-chart')
  getOrgChart(@CurrentUser() user: JwtPayload) {
    return this.employees.getOrgChart(user);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.employees.findOne(id, user);
  }

  // HR, or the person themself: the service checks whose record it is.
  @Get(':id/salary-history')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  salaryHistory(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.salaries.history(id, user);
  }

  @Post()
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  create(@Body() dto: CreateEmployeeDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.accounts.create(dto, user, extractIp(req));
  }

  // Declared before ':id', which would otherwise take 'manager' as an employee id.
  @Patch('manager')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  assignManager(@Body() dto: AssignManagerDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.managers.assign(dto, user, extractIp(req));
  }

  @Patch(':id')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateEmployeeDto,
    @CurrentUser() user: JwtPayload,
    @Req() req: Request,
  ) {
    return this.accounts.update(id, dto, user, extractIp(req));
  }

  @Post(':id/reset-password')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  resetPassword(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.accounts.resetPassword(id, user, extractIp(req));
  }

  @Patch(':id/deactivate')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  deactivate(@Param('id') id: string, @Body() dto: DeactivateEmployeeDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.accounts.deactivate(id, user, dto, extractIp(req));
  }
}
