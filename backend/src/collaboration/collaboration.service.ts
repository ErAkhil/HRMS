import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { dayWindow } from '../meetings/meetings.logic';
import { orgTimeZone } from '../meetings/org-time-zone';
import { visibleChannels } from './channel-access';
import { NEWEST_FIRST, olderThan } from './message-page.logic';
import { createdEvent, emitToChannel } from './channel-events';
import { channelSlug, publicNameFor } from './channel-name.logic';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

const NAME_TAKEN = 'That channel name is not available. Try another one.';

type ReadReceipt = {
  userId: string;
  name: string;
  avatar: string | null;
  readAt: string;
};

@Injectable()
export class CollaborationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  async getChannels(user: JwtPayload) {
    const channels = await this.prisma.channel.findMany({
      where: visibleChannels(user),
      include: {
        _count: { select: { messages: true, participants: true } },
        participants: { where: { userId: user.sub }, select: { id: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    type UnreadRow = { channelId: string; unread: number };
    const unreadRows =
      channels.length > 0
        ? await this.prisma.$queryRaw<UnreadRow[]>(Prisma.sql`
            SELECT m."channelId", COUNT(*)::int AS unread
            FROM "messages" m
            JOIN "channel_participants" cp
              ON cp."channelId" = m."channelId"
              AND cp."userId" = ${user.sub}
            WHERE m."channelId" IN (${Prisma.join(channels.map((channel) => channel.id))})
              AND m."senderId" <> ${user.sub}
              AND (cp."lastReadAt" IS NULL OR m."createdAt" > cp."lastReadAt")
            GROUP BY m."channelId"
          `)
        : [];
    const unreadMap = new Map(unreadRows.map((row) => [row.channelId, Number(row.unread)]));

    return channels.map((ch) => ({
      id: ch.id,
      name: ch.name,
      isPrivate: ch.isPrivate,
      participantCount: ch._count.participants,
      messageCount: ch._count.messages,
      lastMessage: ch.messages[0]?.content ?? null,
      lastMessageAt: ch.messages[0]?.createdAt.toISOString() ?? null,
      unread: unreadMap.get(ch.id) ?? 0,
      /** Only members count unread messages; reading a public channel doesn't make anyone a member. */
      joined: ch.participants.length > 0,
    }));
  }

  async getChannelMessages(channelId: string, user: JwtPayload, before?: string) {
    const channel = await this.prisma.channel.findFirst({
      where: { AND: [visibleChannels(user), { id: channelId }] },
    });
    if (!channel) throw new NotFoundException('Channel not found');

    const cursor = before
      ? await this.prisma.message.findFirst({ where: { id: before, channelId }, select: { id: true, createdAt: true } })
      : null;
    if (before && !cursor) throw new NotFoundException('Message not found in this channel');

    const newestFirst = await this.prisma.message.findMany({
      where: { channelId, ...(cursor && olderThan(cursor)) },
      orderBy: NEWEST_FIRST,
      take: 50,
    });
    const messages = newestFirst.reverse();

    const participants = await this.prisma.channelParticipant.findMany({
      where: { channelId },
      select: { userId: true, lastReadMessageId: true, lastReadAt: true },
    });

    const senderIds = [...new Set(messages.map((m) => m.senderId).filter((id): id is string => id !== null))];
    const employees =
      senderIds.length > 0
        ? await this.prisma.employee.findMany({
            where: { userId: { in: senderIds }, orgId: user.orgId },
            select: { userId: true, firstName: true, lastName: true, avatarUrl: true },
          })
        : [];
    const empMap = new Map(employees.flatMap((e) => e.userId ? [[e.userId, e] as const] : []));
    const participantEmpRows =
      participants.length > 0
        ? await this.prisma.employee.findMany({
            where: { userId: { in: participants.map((p) => p.userId) }, orgId: user.orgId },
            select: { userId: true, firstName: true, lastName: true, avatarUrl: true },
          })
        : [];
    const participantEmpMap = new Map(participantEmpRows.flatMap((e) => e.userId ? [[e.userId, e] as const] : []));

    return messages.map((m) => {
      const emp = m.senderId ? empMap.get(m.senderId) : null;
      const readers: ReadReceipt[] = participants
        .filter((participant) => participant.lastReadMessageId === m.id && participant.userId !== m.senderId)
        .map((participant) => {
          const readerEmp = participantEmpMap.get(participant.userId);
          return {
            userId: participant.userId,
            name: readerEmp ? `${readerEmp.firstName} ${readerEmp.lastName}` : 'Unknown',
            avatar: readerEmp?.avatarUrl ?? null,
            readAt: participant.lastReadAt?.toISOString() ?? m.createdAt.toISOString(),
          };
        });
      return {
        id: m.id,
        content: m.content,
        senderId: m.senderId,
        senderName: emp ? `${emp.firstName} ${emp.lastName}` : 'Unknown',
        senderAvatar: emp?.avatarUrl ?? null,
        isMe: m.senderId === user.sub,
        createdAt: m.createdAt.toISOString(),
        readBy: readers,
      };
    });
  }

  async sendMessage(channelId: string, content: string, user: JwtPayload) {
    const channel = await this.prisma.channel.findFirst({
      where: { AND: [visibleChannels(user), { id: channelId }] },
    });
    if (!channel) throw new NotFoundException('Channel not found');

    const trimmed = content.trim();
    const message = await this.prisma.message.create({
      data: { channelId, senderId: user.sub, content: trimmed },
    });

    await this.prisma.channelParticipant.upsert({
      where: { channelId_userId: { channelId, userId: user.sub } },
      create: {
        channelId,
        userId: user.sub,
        lastReadMessageId: message.id,
        lastReadAt: message.createdAt,
      },
      update: {
        lastReadMessageId: message.id,
        lastReadAt: message.createdAt,
      },
    });

    const emp = user.employeeId
      ? await this.prisma.employee.findUnique({
          where: { id: user.employeeId },
          select: { firstName: true, lastName: true, avatarUrl: true },
        })
      : null;

    await emitToChannel(this.prisma, this.events, channel, 'message:new', {
      id: message.id,
      channelId,
      channelName: channel.name,
      content: trimmed,
      senderId: user.sub,
      senderName: emp ? `${emp.firstName} ${emp.lastName}` : user.email.split('@')[0],
      senderAvatar: emp?.avatarUrl ?? null,
      createdAt: message.createdAt.toISOString(),
      readBy: [],
    });

    return message;
  }

  async createChannel(name: string, isPrivate: boolean, user: JwtPayload) {
    const slug = channelSlug(name);
    if (!slug) throw new BadRequestException('Channel name is required');

    const channel = await this.prisma.channel
      .create({
        data: {
          orgId: user.orgId,
          name: slug,
          publicName: publicNameFor(slug, isPrivate),
          isPrivate,
          createdBy: user.sub,
          participants: { create: { userId: user.sub, lastReadAt: new Date() } },
        },
      })
      .catch((err: unknown) => {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          // Only public names are unique, and those are visible anyway; a private channel never clashes.
          throw new ConflictException(NAME_TAKEN);
        }
        throw err;
      });

    await emitToChannel(this.prisma, this.events, channel, 'channel:created', createdEvent(channel));

    return channel;
  }

  async markChannelRead(channelId: string, user: JwtPayload) {
    const channel = await this.prisma.channel.findFirst({
      where: { AND: [visibleChannels(user), { id: channelId }] },
    });
    if (!channel) throw new NotFoundException('Channel not found');

    const lastMessage = await this.prisma.message.findFirst({
      where: { channelId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, createdAt: true },
    });

    if (!lastMessage) {
      return { ok: true, lastReadMessageId: null };
    }

    // Only members keep a read position: opening a public channel must not make someone a member.
    const { count } = await this.prisma.channelParticipant.updateMany({
      where: { channelId, userId: user.sub },
      data: { lastReadMessageId: lastMessage.id, lastReadAt: lastMessage.createdAt },
    });
    if (!count) return { ok: true, lastReadMessageId: null };

    const emp = user.employeeId
      ? await this.prisma.employee.findUnique({
          where: { id: user.employeeId },
          select: { firstName: true, lastName: true, avatarUrl: true },
        })
      : null;

    const payload = {
      channelId,
      lastReadMessageId: lastMessage.id,
      lastReadAt: lastMessage.createdAt.toISOString(),
      readerId: user.sub,
      readerName: emp ? `${emp.firstName} ${emp.lastName}` : user.email.split('@')[0],
      readerAvatar: emp?.avatarUrl ?? null,
    };

    await emitToChannel(this.prisma, this.events, channel, 'channel:read', payload);

    return { ok: true, ...payload };
  }

  async getStats(user: JwtPayload) {
    const today = dayWindow(await orgTimeZone(this.prisma, user.orgId));

    const [channelCount, messagesToday] = await Promise.all([
      this.prisma.channel.count({ where: visibleChannels(user) }),
      this.prisma.message.count({
        where: { channel: visibleChannels(user), createdAt: today },
      }),
    ]);

    return { channelCount, messagesToday };
  }
}
