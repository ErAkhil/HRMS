import type { Logger } from '@nestjs/common';
import type { Server } from 'socket.io';
import { acceptsToken, type SessionStateService } from '../auth/session-state.service';

const RECHECK_MS = 60_000;

type SocketOwner = { sub?: string; tv?: number };

/**
 * Closes this server's sockets whose token HTTP would refuse. Another server's sign-out normally arrives through
 * Redis at once; this catches the ones it couldn't announce, or the person would keep receiving chat until they leave.
 */
export async function dropStaleSockets(server: Server, sessions: SessionStateService): Promise<number> {
  // One still being looked up has no owner yet, and that lookup makes the same check.
  const open = (await server.local.fetchSockets()).map((socket) => ({ socket, owner: socket.data as SocketOwner })).filter(({ owner }) => owner.sub);
  if (open.length === 0) return 0;
  const states = await sessions.load([...new Set(open.map(({ owner }) => owner.sub as string))]);
  const stale = open.filter(({ owner }) => {
    const state = states.get(owner.sub as string);
    return !state || !acceptsToken(state, owner.tv);
  });
  for (const { socket } of stale) socket.disconnect(true);
  return stale.length;
}

/** Every server checks its own sockets, so this is not a shared job. */
export function startSocketRecheck(server: Server, sessions: SessionStateService, logger: Logger) {
  setInterval(() => {
    dropStaleSockets(server, sessions).catch((err: Error) => logger.warn(`Could not recheck open sockets: ${err.message}`));
  }, RECHECK_MS).unref();
}
