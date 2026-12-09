import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { OrgSettingsService } from './org-settings.service';
import { UpdateOrgSettingsDto } from './dto/update-org-settings.dto';

@Controller('organizations/me/settings')
@UseGuards(JwtAuthGuard, RolesGuard)
export class OrgSettingsController {
  constructor(private readonly settings: OrgSettingsService) {}

  // Every member needs the org's time zone and working week (attendance, leave day counts).
  @Get()
  get(@CurrentUser() user: JwtPayload) {
    return this.settings.get(user.orgId);
  }

  @Patch()
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  update(@Body() dto: UpdateOrgSettingsDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.settings.update(dto, user, extractIp(req));
  }
}
