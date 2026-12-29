import { Controller, Get, Post, Patch, Body, Param, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { PayrollService } from './payroll.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RunPayrollDto } from './dto/run-payroll.dto';
import { UpdatePayrollSettingsDto } from './dto/payroll-settings.dto';
import { PayrollSettingsService } from './payroll-settings.service';
import { PayrollStatutoryService } from './payroll-statutory.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('payroll')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class PayrollController {
  constructor(
    private readonly payroll: PayrollService,
    private readonly settings: PayrollSettingsService,
    private readonly statutory: PayrollStatutoryService,
  ) {}

  @Get('runs')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  getPayrollRuns(@CurrentUser() user: JwtPayload) {
    return this.payroll.getPayrollRuns(user);
  }

  @Get('runs/latest/payslips')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  getLatestRunPayslips(@CurrentUser() user: JwtPayload) {
    return this.payroll.getLatestRunPayslips(user);
  }

  @Get('settings')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  getSettings(@CurrentUser() user: JwtPayload) {
    return this.settings.get(user.orgId);
  }

  @Patch('settings')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  updateSettings(@Body() dto: UpdatePayrollSettingsDto, @CurrentUser() user: JwtPayload) {
    return this.settings.update(user.orgId, dto);
  }

  @Get('runs/:id/statutory')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  getRunStatutory(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.statutory.forRun(id, user.orgId);
  }

  @Get('insights')
  @MinPlan('PRO_PLUS')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 15 } })
  getInsights(@CurrentUser() user: JwtPayload) {
    return this.payroll.getInsights(user);
  }

  // Payslips already issued stay readable after a downgrade: people need them for loans and tax returns.
  @Get('me/payslips')
  @MinPlan('BASIC')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  getMyPayslips(@CurrentUser() user: JwtPayload) {
    return this.payroll.getMyPayslips(user);
  }

  @Get('payslips/:id')
  @MinPlan('BASIC')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  getPayslip(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.payroll.getPayslip(id, user);
  }

  @Post('run')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 3 } })
  runPayroll(@Body() dto: RunPayrollDto, @CurrentUser() user: JwtPayload) {
    return this.payroll.runPayroll(dto.month, dto.year, user);
  }

  @Get('summary/:year/:month')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  getPayrollSummaryForMonth(
    @Param('year') year: string,
    @Param('month') month: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.payroll.getPayrollSummaryForMonth(parseInt(month), parseInt(year), user);
  }
}
