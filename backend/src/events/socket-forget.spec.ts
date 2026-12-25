import { EventEmitter } from 'events';
import type { Server, Socket } from 'socket.io';
import type { PrismaService } from '../prisma/prisma.service';
import { SocketReach } from './socket-reach';
import { forgetOnLeave } from './socket-forget';
import { INVITES_PER_MINUTE, tooManyInvites } from './call-invite-limit';

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('forgetOnLeave', () => {
  it('drops a remembered channel grant when the socket leaves the channel room, so the next signal checks again', async () => {
    const channel = { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) };
    const reach = new SocketReach({ channel } as unknown as PrismaService, { sub: 'me', orgId: 'o1' });
    const socket = { id: 's1' } as Socket;
    const adapter = new EventEmitter();
    const server = { sockets: { adapter, sockets: new Map([['s1', socket]]) } } as unknown as Server;
    forgetOnLeave(server, (s) => (s === socket ? Promise.resolve({ reach }) : undefined));

    await reach.room({ channelId: 'c1' });
    await reach.room({ channelId: 'c1' });
    expect(channel.findFirst).toHaveBeenCalledTimes(1);

    adapter.emit('leave-room', 'user:me', 's1');
    await flush();
    await reach.room({ channelId: 'c1' });
    expect(channel.findFirst).toHaveBeenCalledTimes(1);

    adapter.emit('leave-room', 'channel:c1', 's1');
    await flush();
    channel.findFirst.mockResolvedValue(null);
    await expect(reach.room({ channelId: 'c1' })).resolves.toBeNull();
    expect(channel.findFirst).toHaveBeenCalledTimes(2);
  });

  it('ignores a socket that is not on this server', () => {
    const adapter = new EventEmitter();
    const sessionOf = jest.fn().mockReturnValue(undefined);
    forgetOnLeave({ sockets: { adapter, sockets: new Map() } } as unknown as Server, sessionOf);
    expect(() => adapter.emit('leave-room', 'channel:c1', 'elsewhere')).not.toThrow();
  });
});

describe('tooManyInvites', () => {
  it(`allows ${INVITES_PER_MINUTE} call invites a minute from one socket, then refuses until the minute has passed`, () => {
    const session: { invites?: number[] } = {};
    const start = 1_000_000;
    for (let i = 0; i < INVITES_PER_MINUTE; i++) expect(tooManyInvites(session, start + i)).toBe(false);
    expect(tooManyInvites(session, start + 30_000)).toBe(true);
    expect(tooManyInvites(session, start + 60_001)).toBe(false);
  });
});
