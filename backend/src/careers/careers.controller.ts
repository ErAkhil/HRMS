import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { extractIp } from '../common/utils/extract-ip';
import { CareersService } from './careers.service';
import { CreateIntroductionDto, ListIntroductionsDto, UpdateIntroductionDto } from './dto/careers.dto';
import { EMAIL_DAILY_LIMIT } from './careers.logic';

const HOUR = 3_600_000;

@Controller('careers/introductions')
export class CareersController {
  constructor(private readonly careers: CareersService) {}

  // Signed out: "default" counts per email in the body (trackCaller), "ip" per visitor address.
  @Post()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 24 * HOUR, limit: EMAIL_DAILY_LIMIT }, ip: { ttl: HOUR, limit: 5 } })
  submit(@Body() dto: CreateIntroductionDto, @Req() req: Request) {
    return this.careers.submit(dto, extractIp(req));
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  list(@Query() query: ListIntroductionsDto) {
    return this.careers.list(query);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  get(@Param('id') id: string) {
    return this.careers.get(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  update(@Param('id') id: string, @Body() dto: UpdateIntroductionDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.careers.update(id, dto, user, extractIp(req));
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.careers.remove(id, user, extractIp(req));
  }
}
