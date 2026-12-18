import { Controller, Get, Post, Patch, Delete, Body, Param, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { OrganizationsService } from './organizations.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateOrgDto } from './dto/create-org.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { UpgradeRequestDto } from './dto/upgrade-request.dto';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('organizations')
@UseGuards(JwtAuthGuard, RolesGuard)
export class OrganizationsController {
  constructor(private orgs: OrganizationsService) {}

  @Get()
  @Roles('SUPER_ADMIN')
  getAll() {
    return this.orgs.getAll();
  }

  @Post()
  @Roles('SUPER_ADMIN')
  create(
    @Body() dto: CreateOrgDto,
    @CurrentUser() user: JwtPayload,
    @Req() req: Request,
  ) {
    return this.orgs.create(dto, user, extractIp(req));
  }

  @Patch('plan')
  @Roles('SUPER_ADMIN')
  updatePlan(
    @Body() dto: UpdatePlanDto,
    @CurrentUser() user: JwtPayload,
    @Req() req: Request,
  ) {
    return this.orgs.updatePlan(dto, user, extractIp(req));
  }

  @Post('upgrade-request')
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  requestUpgrade(
    @Body() dto: UpgradeRequestDto,
    @CurrentUser() user: JwtPayload,
    @Req() req: Request,
  ) {
    return this.orgs.requestUpgrade(dto, user, extractIp(req));
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN')
  delete(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.orgs.delete(id, user);
  }
}
