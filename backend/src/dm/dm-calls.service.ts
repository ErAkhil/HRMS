import { Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { acceptStoredCall, closeStaleCalls, endStoredCall } from '../events/call-record';
import { ownConversations } from './dm-access';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

/** Calls between two people through the REST API. The web app uses socket signalling; these keep the same rules. */
@Injectable()
export class DmCallsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  async initiateCall(conversationId: string, callType: 'audio' | 'video', user: JwtPayload) {
    const convo = await this.prisma.directConversation.findFirst({ where: { AND: [ownConversations(user), { id: conversationId }] } });
    if (!convo) throw new ForbiddenException('Not a participant');
    await closeStaleCalls(this.prisma, { orgId: user.orgId, conversationId });

    const call = await this.prisma.videoCall.create({
      data: {
        orgId: user.orgId,
        conversationId,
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
    const calleeId = convo.user1Id === user.sub ? convo.user2Id : convo.user1Id;

    this.events.emitToUser(calleeId, 'call:incoming', {
      callId: call.id,
      conversationId,
      callType,
      callerId: user.sub,
      callerName,
      startedAt: call.createdAt.toISOString(),
    });
    return call;
  }

  async acceptCall(callId: string, user: JwtPayload) {
    const call = await this.ownCall(callId, user);
    await acceptStoredCall(this.prisma, call, user.sub);
    await this.prisma.callParticipant.upsert({
      where: { callId_userId: { callId, userId: user.sub } },
      create: { callId, userId: user.sub },
      update: {},
    });
    this.events.emitToUser(call.initiatorId, 'call:accepted', { callId, acceptedById: user.sub });
    return { ok: true };
  }

  /** Ending twice is harmless: the second time changes and tells nothing. */
  async endCall(callId: string, user: JwtPayload) {
    await this.ownCall(callId, user);
    const durationSeconds = await endStoredCall(this.prisma, callId);
    if (durationSeconds === null) return { ok: true };

    await this.prisma.callParticipant.updateMany({ where: { callId, userId: user.sub }, data: { leftAt: new Date() } });
    const otherParticipant = await this.prisma.callParticipant.findFirst({ where: { callId, userId: { not: user.sub } } });
    if (otherParticipant) {
      this.events.emitToUser(otherParticipant.userId, 'call:ended', { callId, endedBy: user.sub, durationSeconds });
    }
    return { ok: true };
  }

  private async ownCall(callId: string, user: JwtPayload) {
    const call = await this.prisma.videoCall.findFirst({
      where: { id: callId, orgId: user.orgId, conversation: ownConversations(user) },
    });
    if (!call) throw new NotFoundException('Call not found');
    return call;
  }
}
