import type { PrismaService } from '../prisma/prisma.service';
import type { EventsGateway } from '../events/events.gateway';

type EventChannel = { id: string; orgId: string; isPrivate: boolean; createdBy: string };

export function createdEvent(channel: { id: string; name: string; isPrivate: boolean; createdBy: string; createdAt: Date }) {
  return {
    id: channel.id,
    name: channel.name,
    isPrivate: channel.isPrivate,
    createdBy: channel.createdBy,
    createdAt: channel.createdAt.toISOString(),
  };
}

/** Private channel events go only to its members; everything else goes to the whole org. */
export async function emitToChannel(prisma: PrismaService, events: EventsGateway, channel: EventChannel, event: string, payload: unknown) {
  if (!channel.isPrivate) {
    events.emitToOrg(channel.orgId, event, payload);
    return;
  }
  const members = await prisma.channelParticipant.findMany({ where: { channelId: channel.id }, select: { userId: true } });
  for (const id of new Set([channel.createdBy, ...members.map((m) => m.userId)])) events.emitToUser(id, event, payload);
}
