import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Req, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { OrganizationsService } from './organizations.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { OrgAdminService } from './org-admin.service';
import { AssignAdminDto } from './dto/assign-admin.dto';
import { ListOrgsDto } from './dto/list-orgs.dto';
import { CreateOrgDto } from './dto/create-org.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { UpgradeRequestDto } from './dto/upgrade-request.dto';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('organizations')
@UseGuards(JwtAuthGuard, RolesGuard)
export class OrganizationsController {
  constructor(private readonly orgs: OrganizationsService, private readonly admins: OrgAdminService) {}

  @Get()
  @Roles('SUPER_ADMIN')
  list(@Query() query: ListOrgsDto) {
    return this.orgs.list(query);
  }

  @Get(':id')
  @Roles('SUPER_ADMIN')
  getOne(@Param('id') id: string) {
    return this.orgs.getOne(id);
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

  @Post(':id/admin')
  @Roles('SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  assignAdmin(@Param('id') id: string, @Body() dto: AssignAdminDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.admins.assign(id, dto, user, extractIp(req));
  }

  @Post(':id/admin/invitation')
  @Roles('SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  resendAdminInvitation(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.admins.resendInvitation(id, user, extractIp(req));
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
  delete(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.orgs.delete(id, user, extractIp(req));
  }
}
