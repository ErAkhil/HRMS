import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { AssetsService } from './assets.service';
import { AssetStatusDto, AssetsQueryDto, AssignAssetDto, ReturnAssetDto, SaveAssetDto } from './dto/asset.dto';

@Controller('assets')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO_PLUS')
export class AssetsController {
  constructor(private readonly assets: AssetsService) {}

  @Get('mine')
  mine(@CurrentUser() user: JwtPayload) {
    return this.assets.mine(user);
  }

  @Get()
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  list(@Query() query: AssetsQueryDto, @CurrentUser() user: JwtPayload) {
    return this.assets.list(query, user);
  }

  @Get(':id')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  get(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.assets.get(id, user);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  create(@Body() dto: SaveAssetDto, @CurrentUser() user: JwtPayload) {
    return this.assets.create(dto, user);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  update(@Param('id') id: string, @Body() dto: SaveAssetDto, @CurrentUser() user: JwtPayload) {
    return this.assets.update(id, dto, user);
  }

  @Patch(':id/status')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  setStatus(@Param('id') id: string, @Body() dto: AssetStatusDto, @CurrentUser() user: JwtPayload) {
    return this.assets.setStatus(id, dto, user);
  }

  @Post(':id/assign')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  assign(@Param('id') id: string, @Body() dto: AssignAssetDto, @CurrentUser() user: JwtPayload) {
    return this.assets.assign(id, dto, user);
  }

  @Post(':id/return')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  returnAsset(@Param('id') id: string, @Body() dto: ReturnAssetDto, @CurrentUser() user: JwtPayload) {
    return this.assets.returnAsset(id, dto, user);
  }
}
