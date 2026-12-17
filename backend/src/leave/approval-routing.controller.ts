import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { ApprovalChainsService } from './approval-chains.service';
import { DelegationService } from './delegation.service';
import { ApprovalChainDto, AssignChainDto, CreateDelegationDto } from './dto/approval-chain.dto';

@Controller('leave')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class ApprovalRoutingController {
  constructor(private readonly chains: ApprovalChainsService, private readonly delegations: DelegationService) {}

  @Get('approval-chains')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  async listChains(@CurrentUser() user: JwtPayload) {
    const [chains, approvers, employees] = await Promise.all([
      this.chains.list(user.orgId),
      this.chains.approvers(user.orgId),
      this.chains.employees(user.orgId),
    ]);
    return { chains, approvers, employees };
  }

  @Post('approval-chains')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  createChain(@Body() dto: ApprovalChainDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.chains.save(dto, user, extractIp(req));
  }

  @Put('approval-chains/:id')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  updateChain(@Param('id') id: string, @Body() dto: ApprovalChainDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.chains.save(dto, user, extractIp(req), id);
  }

  @Delete('approval-chains/:id')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  deleteChain(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.chains.remove(id, user, extractIp(req));
  }

  @Post('approval-chains/assign')
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  assign(@Body() dto: AssignChainDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.chains.assign(dto.chainId ?? null, dto.employeeIds, user, extractIp(req));
  }

  @Get('delegations')
  @Roles('MANAGER', 'HR_ADMIN', 'SUPER_ADMIN')
  async listDelegations(@CurrentUser() user: JwtPayload) {
    const [delegations, people] = await Promise.all([this.delegations.list(user), this.chains.approvers(user.orgId)]);
    return { delegations, people };
  }

  @Post('delegations')
  @Roles('MANAGER', 'HR_ADMIN', 'SUPER_ADMIN')
  createDelegation(@Body() dto: CreateDelegationDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.delegations.create(dto, user, extractIp(req));
  }

  @Patch('delegations/:id/cancel')
  @Roles('MANAGER', 'HR_ADMIN', 'SUPER_ADMIN')
  cancelDelegation(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.delegations.cancel(id, user, extractIp(req));
  }
}
