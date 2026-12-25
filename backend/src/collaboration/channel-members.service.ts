import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { visibleChannels } from './channel-access';
import { createdEvent, emitToChannel } from './channel-events';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

/** Who is in a channel, and the changes people make to their own place and messages in it. */
@Injectable()
export class ChannelMembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  async getChannelParticipants(channelId: string, user: JwtPayload) {
    await this.visible(channelId, user);
    const participants = await this.prisma.channelParticipant.findMany({ where: { channelId } });
    const userIds = participants.map((p) => p.userId);
    const employees = userIds.length > 0
      ? await this.prisma.employee.findMany({
          where: { userId: { in: userIds }, orgId: user.orgId },
          select: { userId: true, firstName: true, lastName: true, avatarUrl: true, title: true },
        })
      : [];
    const empMap = new Map(employees.map((e) => [e.userId, e]));

    return participants.map((p) => {
      const emp = empMap.get(p.userId);
      return {
        userId: p.userId,
        name: emp ? `${emp.firstName} ${emp.lastName}` : 'Unknown',
        avatar: emp?.avatarUrl ?? null,
        title: emp?.title ?? null,
        joinedAt: p.joinedAt.toISOString(),
      };
    });
  }

  /** Anyone who can see a channel may add a colleague; for a private channel this is what grants access. */
  async addMember(channelId: string, userId: string, user: JwtPayload) {
    const channel = await this.visible(channelId, user);
    const target = await this.prisma.user.findFirst({ where: { id: userId, orgId: user.orgId, isActive: true }, select: { id: true } });
    if (!target) throw new NotFoundException('User not found');

    const { count } = await this.prisma.channelParticipant.createMany({ data: [{ channelId, userId }], skipDuplicates: true });
    // Everyone already has the public channels; only a private one is new to the person added.
    if (count > 0 && channel.isPrivate) this.events.emitToUser(userId, 'channel:created', createdEvent(channel));
    return { success: true };
  }

  /** Reading a public channel doesn't make anyone a member; this does. Messages until now count as read. */
  async join(channelId: string, user: JwtPayload) {
    await this.visible(channelId, user);
    const now = new Date();
    await this.prisma.channelParticipant.upsert({
      where: { channelId_userId: { channelId, userId: user.sub } },
      create: { channelId, userId: user.sub, lastReadAt: now },
      update: {},
    });
    return { ok: true };
  }

  /** Leaving a private channel removes access to it; whoever created it keeps it, since they always see it. */
  async leave(channelId: string, user: JwtPayload) {
    const channel = await this.visible(channelId, user);
    if (channel.isPrivate && channel.createdBy === user.sub) {
      throw new BadRequestException('You created this private channel, so you cannot leave it');
    }
    await this.prisma.channelParticipant.deleteMany({ where: { channelId, userId: user.sub } });
    // A private channel is gone for them: their open tabs stop getting its messages and calls, and can't signal into it.
    if (channel.isPrivate) this.events.removeFromChannel(user.sub, channelId);
    return { ok: true };
  }

  /** Only the sender may delete a message, and only in a channel they can still see. */
  async deleteMessage(messageId: string, user: JwtPayload) {
    const message = await this.prisma.message.findFirst({
      where: { id: messageId, channel: visibleChannels(user) },
      select: { id: true, senderId: true, channel: { select: { id: true, orgId: true, isPrivate: true, createdBy: true } } },
    });
    if (!message) throw new NotFoundException('Message not found');
    if (message.senderId !== user.sub) throw new BadRequestException('You can only delete your own messages');

    const { count } = await this.prisma.message.deleteMany({ where: { id: messageId, senderId: user.sub } });
    if (count) await emitToChannel(this.prisma, this.events, message.channel, 'message:deleted', { id: messageId, channelId: message.channel.id });
    return { ok: true };
  }

  private async visible(channelId: string, user: JwtPayload) {
    const channel = await this.prisma.channel.findFirst({ where: { AND: [visibleChannels(user), { id: channelId }] } });
    if (!channel) throw new NotFoundException('Channel not found');
    return channel;
  }
}
