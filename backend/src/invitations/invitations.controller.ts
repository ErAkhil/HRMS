import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { extractIp } from '../common/utils/extract-ip';
import { InvitationsService } from './invitations.service';
import { InvitationAcceptService } from './invitation-accept.service';
import { AcceptInvitationDto, CheckInvitationDto, InvitationStatusDto, SendInvitationsDto } from './dto/invitation.dto';

/** In every plan: inviting the team is how a company starts using the product. */
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService, private readonly acceptance: InvitationAcceptService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  send(@Body() dto: SendInvitationsDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.invitations.send(dto.userIds, user, extractIp(req));
  }

  @Post('everyone')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 3 } })
  sendToEveryone(@CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.invitations.sendToEveryone(user, extractIp(req));
  }

  @Get('status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  status(@Query() query: InvitationStatusDto, @CurrentUser() user: JwtPayload) {
    return this.invitations.status(user.orgId, query.userIds);
  }

  @Post(':id/revoke')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('HR_ADMIN', 'SUPER_ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  revoke(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.invitations.revoke(id, user, extractIp(req));
  }

  // Signed out. The token has 256 bits, so these limits only keep the endpoints cheap.
  @Get('accept/check')
  @Throttle({ default: { ttl: 60_000, limit: 30 }, ip: { ttl: 60_000, limit: 120 } })
  check(@Query() query: CheckInvitationDto) {
    return this.acceptance.check(query.token);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 10 }, ip: { ttl: 60_000, limit: 60 } })
  accept(@Body() dto: AcceptInvitationDto) {
    return this.acceptance.accept(dto.token, dto.password);
  }
}
