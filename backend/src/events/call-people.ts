import type { PrismaService } from '../prisma/prisma.service';
import { visibleChannels } from '../collaboration/channel-access';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { isId } from './socket-reach';

/** The rooms a channel's calls ring in, or null when this user can't see the channel. Sockets never join `channel:` rooms on their own. */
export async function channelCallAudience(prisma: PrismaService, user: JwtPayload, channelId: unknown) {
  if (!isId(channelId)) return null;
  const channel = await prisma.channel.findFirst({
    where: { AND: [visibleChannels(user), { id: channelId }] },
    select: { name: true, isPrivate: true, createdBy: true, participants: { select: { userId: true } } },
  });
  if (!channel) return null;
  const rooms = channel.isPrivate
    ? [...new Set([channel.createdBy, ...channel.participants.map((p) => p.userId)])].map((id) => `user:${id}`)
    : [`org:${user.orgId}`];
  return { channelId, channelName: channel.name, rooms };
}

/** The name shown on the ringing screen. Never taken from the client, which could claim to be anyone. */
export async function callerNameOf(prisma: PrismaService, user: JwtPayload): Promise<string> {
  const employee = await prisma.employee.findFirst({
    where: { userId: user.sub, orgId: user.orgId },
    select: { firstName: true, lastName: true },
  });
  return employee ? `${employee.firstName} ${employee.lastName}` : user.email.split('@')[0];
}
