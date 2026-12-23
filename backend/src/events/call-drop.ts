import type { Logger } from '@nestjs/common';
import type { Server } from 'socket.io';
import type { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { channelCallAudience } from './call-people';
import { isId } from './socket-reach';

/** The call a socket is on. Kept with that socket, so only the server holding the connection needs it. */
export type SocketCall = { peerId?: string; channelId?: string };

/** Long enough for a browser that lost its connection for a moment to be back. */
export const RECONNECT_GRACE_MS = 6_000;

export const socketCall = (peerId: unknown, channelId: unknown): SocketCall => ({
  ...(isId(peerId) && { peerId }),
  ...(isId(channelId) && { channelId }),
});

/**
 * Ends the call of someone whose connection went, unless they are connected again, on this server or another.
 * `lost` tells the other side that it has to write the call into the chat itself.
 */
export function endIfGone(server: Server, prisma: PrismaService, logger: Logger, user: JwtPayload, call: SocketCall) {
  setTimeout(() => {
    endDroppedCall(server, prisma, user, call).catch((err: Error) => logger.warn(`Could not end a dropped call: ${err.message}`));
  }, RECONNECT_GRACE_MS).unref();
}

async function endDroppedCall(server: Server, prisma: PrismaService, user: JwtPayload, { peerId, channelId }: SocketCall) {
  if ((await server.in(`user:${user.sub}`).fetchSockets()).length > 0) return;
  const rooms = peerId ? [`user:${peerId}`] : (await channelCallAudience(prisma, user, channelId))?.rooms;
  if (rooms) server.to(rooms).emit('call:end', { fromId: user.sub, lost: true, ...(channelId && { channelId }) });
}
