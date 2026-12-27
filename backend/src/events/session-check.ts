import type { Logger } from '@nestjs/common';
import type { Server } from 'socket.io';
import { acceptsToken, type SessionStateService } from '../auth/session-state.service';
import type { RevokedSession, RevokedSessionsService } from '../auth/revoked-sessions.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

/** What HTTP would accept too: the account's current token version, and a sign-in that was not signed out. */
export async function sessionAccepted(sessions: SessionStateService, revoked: RevokedSessionsService, user: JwtPayload) {
  return acceptsToken(await sessions.get(user.sub), user.tv) && !(await revoked.isRevoked(user.sid));
}

/** Drops this server's sockets of one signed-out sign-in; the user's other sign-ins keep theirs. */
export async function dropSession(server: Server, logger: Logger, { userId, sid }: RevokedSession) {
  try {
    const sockets = await server.local.in(`user:${userId}`).fetchSockets();
    for (const s of sockets) if ((s.data as { sid?: string }).sid === sid) s.disconnect(true);
  } catch (err) {
    logger.warn(`Could not drop the sockets of a signed-out session: ${err instanceof Error ? err.message : String(err)}`);
  }
}
