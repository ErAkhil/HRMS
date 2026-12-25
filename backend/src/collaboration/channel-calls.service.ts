import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { acceptStoredCall, closeStaleCalls, endStoredCall } from '../events/call-record';
import { visibleChannels } from './channel-access';
import { ownConversations } from '../dm/dm-access';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

/** Channel calls through the REST API. The web app uses socket signalling; these keep the same rules. */
@Injectable()
export class ChannelCallsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  async initiateChannelCall(channelId: string, callType: 'audio' | 'video', user: JwtPayload) {
    const channel = await this.prisma.channel.findFirst({ where: { AND: [visibleChannels(user), { id: channelId }] } });
    if (!channel) throw new NotFoundException('Channel not found');
    await closeStaleCalls(this.prisma, { orgId: user.orgId, channelId });

    const call = await this.prisma.videoCall.create({
      data: {
        orgId: user.orgId,
        channelId,
        callType,
        initiatorId: user.sub,
        status: 'INITIATED',
        participants: { create: { userId: user.sub } },
      },
    });

    const emp = user.employeeId
      ? await this.prisma.employee.findUnique({ where: { id: user.employeeId }, select: { firstName: true, lastName: true } })
      : null;
    const callerName = emp ? `${emp.firstName} ${emp.lastName}` : user.email.split('@')[0];

    this.events.server.to(`channel:${channelId}`).emit('call:initiated', {
      callId: call.id,
      channelId,
      channelName: channel.name,
      callType,
      initiatorId: user.sub,
      initiatorName: callerName,
      startedAt: call.createdAt.toISOString(),
    });
    return call;
  }

  async acceptCall(callId: string, user: JwtPayload) {
    const call = await this.prisma.videoCall.findFirst({
      where: { id: callId, orgId: user.orgId, channel: visibleChannels(user) },
    });
    if (!call) throw new NotFoundException('Call not found');
    // Others in the channel may still join once someone answered.
    await acceptStoredCall(this.prisma, call, user.sub, true);
    await this.prisma.callParticipant.upsert({
      where: { callId_userId: { callId, userId: user.sub } },
      create: { callId, userId: user.sub },
      update: {},
    });
    this.events.server.to(`channel:${call.channelId}`).emit('call:accepted', { callId, acceptedById: user.sub });
    return { ok: true };
  }

  /** Ending twice is harmless: the second time changes and tells nothing. */
  async endCall(callId: string, user: JwtPayload) {
    const call = await this.prisma.videoCall.findFirst({
      where: {
        id: callId,
        orgId: user.orgId,
        OR: [
          { channel: visibleChannels(user), participants: { some: { userId: user.sub } } },
          { conversation: ownConversations(user) },
        ],
      },
    });
    if (!call) throw new NotFoundException('Call not found');

    const durationSeconds = await endStoredCall(this.prisma, callId);
    if (durationSeconds === null) return { ok: true };
    await this.prisma.callParticipant.updateMany({ where: { callId, userId: user.sub }, data: { leftAt: new Date() } });

    const payload = { callId, endedBy: user.sub, durationSeconds };
    if (call.channelId) {
      this.events.server.to(`channel:${call.channelId}`).emit('call:ended', payload);
    } else if (call.conversationId) {
      const conversation = await this.prisma.directConversation.findFirst({ where: { id: call.conversationId } });
      if (conversation) this.events.emitToUser(conversation.user1Id === user.sub ? conversation.user2Id : conversation.user1Id, 'call:ended', payload);
    }
    return { ok: true };
  }
}
