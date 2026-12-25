import { Controller, Delete, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CollaborationService } from './collaboration.service';
import { ChannelCallsService } from './channel-calls.service';
import { ChannelMembersService } from './channel-members.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SendMessageDto } from './dto/send-message.dto';
import { MessagePageQueryDto } from './dto/message-page-query.dto';
import { AddChannelMemberDto } from './dto/add-channel-member.dto';
import { CreateChannelDto } from './dto/create-channel.dto';
import { InitiateChannelCallDto } from './dto/initiate-channel-call.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('collaboration')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO_MAX')
export class CollaborationController {
  constructor(
    private readonly collaboration: CollaborationService,
    private readonly members: ChannelMembersService,
    private readonly calls: ChannelCallsService,
  ) {}

  @Get('channels')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  getChannels(@CurrentUser() user: JwtPayload) {
    return this.collaboration.getChannels(user);
  }

  @Get('channels/:id/messages')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  getChannelMessages(@Param('id') id: string, @Query() query: MessagePageQueryDto, @CurrentUser() user: JwtPayload) {
    return this.collaboration.getChannelMessages(id, user, query.before);
  }

  @Post('messages')
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  sendMessage(@Body() dto: SendMessageDto, @CurrentUser() user: JwtPayload) {
    return this.collaboration.sendMessage(dto.channelId, dto.content, user);
  }

  @Delete('messages/:id')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  deleteMessage(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.members.deleteMessage(id, user);
  }

  @Post('channels')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  createChannel(@Body() dto: CreateChannelDto, @CurrentUser() user: JwtPayload) {
    return this.collaboration.createChannel(dto.name, dto.isPrivate ?? false, user);
  }

  @Post('channels/:id/read')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  markChannelRead(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.collaboration.markChannelRead(id, user);
  }

  @Get('channels/:id/participants')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  getChannelParticipants(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.members.getChannelParticipants(id, user);
  }

  @Post('channels/:id/participants')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  addMember(@Param('id') id: string, @Body() dto: AddChannelMemberDto, @CurrentUser() user: JwtPayload) {
    return this.members.addMember(id, dto.userId, user);
  }

  @Post('channels/:id/join')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  join(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.members.join(id, user);
  }

  @Delete('channels/:id/participants/me')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  leave(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.members.leave(id, user);
  }

  @Post('calls/channel')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  initiateChannelCall(
    @Body() data: InitiateChannelCallDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.calls.initiateChannelCall(data.channelId, data.callType, user);
  }

  @Post('calls/:callId/accept')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  acceptCall(@Param('callId') callId: string, @CurrentUser() user: JwtPayload) {
    return this.calls.acceptCall(callId, user);
  }

  @Post('calls/:callId/end')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  endCall(@Param('callId') callId: string, @CurrentUser() user: JwtPayload) {
    return this.calls.endCall(callId, user);
  }

  @Get('stats')
  @Throttle({ default: { ttl: 60_000, limit: 15 } })
  getStats(@CurrentUser() user: JwtPayload) {
    return this.collaboration.getStats(user);
  }
}
