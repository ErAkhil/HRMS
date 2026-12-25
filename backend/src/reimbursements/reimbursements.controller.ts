import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ReimbursementsService } from './reimbursements.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ClaimsQueryDto } from './dto/claims-query.dto';
import { SubmitClaimDto } from './dto/submit-claim.dto';
import { UpdateClaimDto } from './dto/update-claim.dto';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('reimbursements')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class ReimbursementsController {
  constructor(private reimbursements: ReimbursementsService) {}

  @Get()
  getClaims(@Query() query: ClaimsQueryDto, @CurrentUser() user: JwtPayload) {
    return this.reimbursements.getClaims(query, user);
  }

  @Post()
  submitClaim(@Body() dto: SubmitClaimDto, @CurrentUser() user: JwtPayload) {
    return this.reimbursements.submitClaim(dto, user);
  }

  // Owner only, while the claim is pending.
  @Patch(':id')
  updateClaim(@Param('id') id: string, @Body() dto: UpdateClaimDto, @CurrentUser() user: JwtPayload) {
    return this.reimbursements.updateClaim(id, dto, user);
  }

  @Delete(':id')
  cancelClaim(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.reimbursements.cancelClaim(id, user, extractIp(req));
  }

  @Patch(':id/approve')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  approveClaim(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Req() req: Request,
  ) {
    return this.reimbursements.approveClaim(id, user, extractIp(req));
  }

  @Patch(':id/reject')
  @Roles('SUPER_ADMIN', 'HR_ADMIN', 'MANAGER')
  rejectClaim(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Req() req: Request,
  ) {
    return this.reimbursements.rejectClaim(id, user, extractIp(req));
  }
}
