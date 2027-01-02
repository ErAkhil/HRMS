import { Controller, Get, Post, Patch, Put, Delete, Body, Param, Query, Req, HttpCode, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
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
import { extractIp } from '../common/utils/extract-ip';
import { TdsChallanDto, TdsReturnFileQueryDto, TdsReturnQueryDto } from './dto/filings.dto';
import { RunFilingsService } from './filings/run-filings.service';
import { TdsChallanService } from './filings/tds-challan.service';
import { TdsReturnService } from './filings/tds-return.service';

@Controller('payroll')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class PayrollController {
  constructor(
    private readonly payroll: PayrollService,
    private readonly settings: PayrollSettingsService,
    private readonly statutory: PayrollStatutoryService,
    private readonly filings: RunFilingsService,
    private readonly challans: TdsChallanService,
    private readonly tdsReturns: TdsReturnService,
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

  @Get('runs/:id/filings/ecr')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  getEcr(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.filings.file('ecr', id, user.orgId);
  }

  @Get('runs/:id/filings/esi')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  getEsiFile(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.filings.file('esi', id, user.orgId);
  }

  @Get('runs/:id/filings/pt')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  getPtFile(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.filings.file('pt', id, user.orgId);
  }

  @Get('runs/:id/tds-challan')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  getTdsChallan(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.challans.get(id, user.orgId);
  }

  @Put('runs/:id/tds-challan')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  saveTdsChallan(@Param('id') id: string, @Body() dto: TdsChallanDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.challans.save(id, user, dto, extractIp(req));
  }

  @Delete('runs/:id/tds-challan')
  @HttpCode(204)
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  removeTdsChallan(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.challans.remove(id, user, extractIp(req));
  }

  @Get('tds-returns')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  getTdsReturn(@Query() query: TdsReturnQueryDto, @CurrentUser() user: JwtPayload) {
    return this.tdsReturns.summary(user.orgId, query.fy, query.quarter);
  }

  @Get('tds-returns/file')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  getTdsReturnFile(@Query() query: TdsReturnFileQueryDto, @CurrentUser() user: JwtPayload) {
    return this.tdsReturns.file(user.orgId, query.fy, query.quarter, query.part);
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
