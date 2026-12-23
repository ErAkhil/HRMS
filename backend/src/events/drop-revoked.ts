import type { Logger } from '@nestjs/common';
import type { Server } from 'socket.io';
import { acceptsToken, type SessionStateService } from '../auth/session-state.service';

/** Drops sockets whose token HTTP would refuse too. A role change keeps the token version, so those stay. */
export async function dropRevoked(server: Server, sessions: SessionStateService, logger: Logger, userId: string) {
  // Only this server's sockets: the others hear about the change themselves (see SessionStateService).
  const room = server.local.in(`user:${userId}`);
  try {
    const sockets = await room.fetchSockets();
    if (sockets.length === 0) return;
    const state = await sessions.get(userId);
    for (const s of sockets) if (!acceptsToken(state, (s.data as { tv?: number }).tv)) s.disconnect(true);
    return;
  } catch (err) {
    logger.warn(`Could not recheck ${userId}, disconnecting: ${err instanceof Error ? err.message : String(err)}`);
  }
  room.disconnectSockets(true);
}
