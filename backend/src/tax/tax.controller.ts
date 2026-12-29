import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { TaxDeclarationsService } from './tax-declarations.service';
import { TaxPeopleService } from './tax-people.service';
import { TaxStatementService } from './tax-statement.service';
import {
  CreateDeclarationDto,
  DeclarationsQueryDto,
  FyQueryDto,
  HrSetRegimeDto,
  PriorIncomeDto,
  ReviewDeclarationDto,
  SetRegimeDto,
  TaxPeopleQueryDto,
  UpdateDeclarationDto,
} from './dto/tax.dto';

@Controller('tax')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class TaxController {
  constructor(
    private readonly declarations: TaxDeclarationsService,
    private readonly people: TaxPeopleService,
    private readonly statements: TaxStatementService,
  ) {}

  @Get('me')
  me(@Query() query: FyQueryDto, @CurrentUser() user: JwtPayload) {
    return this.statements.me(user, query.fy);
  }

  @Put('me/regime')
  setMyRegime(@Body() dto: SetRegimeDto, @CurrentUser() user: JwtPayload) {
    return this.people.setOwnRegime(user, dto.regime);
  }

  @Get('me/form16')
  myForm16(@Query() query: FyQueryDto, @CurrentUser() user: JwtPayload) {
    return this.statements.myForm16(user, query.fy);
  }

  @Post('me/declarations')
  declare(@Body() dto: CreateDeclarationDto, @CurrentUser() user: JwtPayload) {
    return this.declarations.create(user, dto);
  }

  @Patch('me/declarations/:id')
  updateDeclaration(@Param('id') id: string, @Body() dto: UpdateDeclarationDto, @CurrentUser() user: JwtPayload) {
    return this.declarations.update(user, id, dto);
  }

  @Delete('me/declarations/:id')
  deleteDeclaration(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.declarations.remove(user, id);
  }

  @Get('declarations')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  listDeclarations(@Query() query: DeclarationsQueryDto, @CurrentUser() user: JwtPayload) {
    return this.declarations.list(user, query);
  }

  @Patch('declarations/:id/review')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  review(@Param('id') id: string, @Body() dto: ReviewDeclarationDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.declarations.review(user, id, dto, extractIp(req));
  }

  @Get('employees')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  listPeople(@Query() query: TaxPeopleQueryDto, @CurrentUser() user: JwtPayload) {
    return this.people.list(user, query);
  }

  @Put('employees/:employeeId/regime')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  setRegime(@Param('employeeId') employeeId: string, @Body() dto: HrSetRegimeDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.people.hrSetRegime(user, employeeId, dto.fy, dto.regime, extractIp(req));
  }

  @Put('employees/:employeeId/prior-income')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  setPriorIncome(@Param('employeeId') employeeId: string, @Body() dto: PriorIncomeDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.people.setPriorIncome(user, employeeId, dto, extractIp(req));
  }

  @Get('employees/:employeeId/form16')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  employeeForm16(@Param('employeeId') employeeId: string, @Query() query: FyQueryDto, @CurrentUser() user: JwtPayload) {
    return this.statements.employeeForm16(user, employeeId, query.fy);
  }
}
