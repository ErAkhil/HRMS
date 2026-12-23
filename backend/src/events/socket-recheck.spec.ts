import type { Server } from 'socket.io';
import { SessionStateService } from '../auth/session-state.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { RedisService } from '../redis/redis.service';
import { dropStaleSockets } from './socket-recheck';

const row = (id: string, over: object = {}) => ({ id, isActive: true, tokenVersion: 0, mustChangePassword: false, role: 'EMPLOYEE', ...over });
const socketOf = (data: object) => ({ data, disconnect: jest.fn() });

function setup(rows: object[]) {
  const findMany = jest.fn().mockResolvedValue(rows);
  const sessions = new SessionStateService({ user: { findMany } } as unknown as PrismaService, { subscribe: jest.fn() } as unknown as RedisService);
  const run = (sockets: object[]) => dropStaleSockets({ local: { fetchSockets: () => Promise.resolve(sockets) } } as unknown as Server, sessions);
  return { findMany, run };
}

describe('dropStaleSockets', () => {
  it('closes only the sockets whose token is no longer accepted', async () => {
    const { findMany, run } = setup([row('fine', { tokenVersion: 2 }), row('signedOut', { tokenVersion: 1 }), row('inactive', { isActive: false })]);
    const [fine, old, inactive, deleted] = [{ sub: 'fine', tv: 2 }, { sub: 'signedOut', tv: 0 }, { sub: 'inactive' }, { sub: 'deleted' }].map(socketOf);
    const renewed = socketOf({ sub: 'signedOut', tv: 1 });
    expect(await run([fine, old, renewed, inactive, deleted])).toBe(3);
    for (const s of [old, inactive, deleted]) expect(s.disconnect).toHaveBeenCalledWith(true);
    for (const s of [fine, renewed]) expect(s.disconnect).not.toHaveBeenCalled();
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('leaves sockets that are still signing in, and asks nothing when none are open', async () => {
    const { findMany, run } = setup([]);
    const pending = socketOf({});
    expect(await run([pending])).toBe(0);
    expect(pending.disconnect).not.toHaveBeenCalled();
    expect(findMany).not.toHaveBeenCalled();
  });

  it('keeps everyone connected when the database cannot answer', async () => {
    const { findMany, run } = setup([]);
    findMany.mockRejectedValue(new Error('db down'));
    const socket = socketOf({ sub: 'fine' });
    await expect(run([socket])).rejects.toThrow('db down');
    expect(socket.disconnect).not.toHaveBeenCalled();
  });
});
