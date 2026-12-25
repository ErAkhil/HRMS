import type { Server, Socket } from 'socket.io';
import type { SocketReach } from './socket-reach';

/**
 * When a socket leaves a channel's room, on whichever server holds it (a leave asked for on another server reaches it
 * through the adapter), its remembered right to signal that channel is dropped too, so the next signal checks again.
 */
export function forgetOnLeave(server: Server, sessionOf: (socket: Socket) => Promise<{ reach: SocketReach } | null> | undefined) {
  const adapter = server.sockets?.adapter;
  if (!adapter) return;
  adapter.on('leave-room', (room: string, socketId: string) => {
    if (!room.startsWith('channel:')) return;
    const socket = server.sockets.sockets.get(socketId);
    void sessionOf(socket as Socket)?.then((session) => session?.reach.forget(room));
  });
}
