import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { Server, Socket } from 'socket.io';
import { SessionStateService } from '../auth/session-state.service';
import type { PlanService } from '../plan/plan.service';
import { RedisService } from '../redis/redis.service';
import type { PrismaService } from '../prisma/prisma.service';
import { RECONNECT_GRACE_MS } from './call-drop';
import { EventsGateway } from './events.gateway';

const flush = () => new Promise((resolve) => setImmediate(resolve));
const asJson = (value: unknown) => JSON.stringify(value);

type FakeSocket = { data: object; rooms: Set<string>; disconnect: jest.Mock; join: jest.Mock; leave: jest.Mock; broadcast: { to: jest.Mock } };

function setup() {
  const accounts = new Map<string, { orgId: string; isActive: boolean; tokenVersion?: number; mustChangePassword?: boolean }>([
    ['me', { orgId: 'o1', isActive: true }],
    ['colleague', { orgId: 'o1', isActive: true }],
    ['outsider', { orgId: 'o2', isActive: true }],
  ]);
  const account = {
    findUnique: jest.fn(({ where }: { where: { id: string } }) => {
      const row = accounts.get(where.id);
      return Promise.resolve(row ? { tokenVersion: 0, mustChangePassword: false, role: 'EMPLOYEE', ...row } : null);
    }),
    findFirst: jest.fn(({ where }: { where: { id: string; orgId: string } }) =>
      Promise.resolve(accounts.get(where.id)?.orgId === where.orgId ? { id: where.id } : null)),
  };
  // Only "open" and "mine" pass visibleChannels() for these users; "secret" and "foreign" do not.
  const channel = {
    findFirst: jest.fn(({ where }: { where: { AND: [unknown, { id: string }] } }) => {
      const id = where.AND[1].id;
      const row = { id, name: id, createdBy: 'me', participants: [{ userId: 'me' }, { userId: 'colleague' }] };
      return Promise.resolve(id === 'open' ? { ...row, isPrivate: false } : id === 'mine' ? { ...row, isPrivate: true } : null);
    }),
  };
  const directConversation = {
    findFirst: jest.fn(({ where }: { where: { AND: [unknown, { id: string }] } }) => {
      const pair = asJson(where.AND[0]);
      return Promise.resolve(where.AND[1].id === 'dm1' && pair.includes('"me"') && pair.includes('"colleague"') ? { id: 'dm1' } : null);
    }),
  };
  const directMessage = {
    create: jest.fn(({ data }: { data: object }) => Promise.resolve({ id: 'm1', createdAt: new Date(0), ...data })),
  };
  const employee = { findFirst: jest.fn().mockResolvedValue({ firstName: 'Real', lastName: 'Name' }) };
  const plans = { hasPlan: jest.fn().mockResolvedValue(true) };
  const prisma = {
    user: account, channel, directConversation, directMessage, employee,
  } as unknown as PrismaService;

  const sockets: FakeSocket[] = [];
  const sent: { room: string; event: string; payload: Record<string, unknown> }[] = [];
  const inRoom = (room: string) => sockets.filter((s) => s.rooms.has(room));
  const sender = (rooms: string | string[]) => ({
    emit: (event: string, payload: Record<string, unknown>) => {
      for (const room of [rooms].flat()) sent.push({ room, event, payload });
    },
  });
  const server = {
    to: sender,
    in: (room: string) => ({
      fetchSockets: () => Promise.resolve(inRoom(room)),
      disconnectSockets: () => inRoom(room).forEach((s) => { s.disconnect(true); }),
    }),
  };

  const sessions = new SessionStateService(prisma, new RedisService());
  const jwt = {
    verify: (raw: string) => {
      const [token, version] = raw.split('#');
      if (token === 'bad') throw new Error('invalid token');
      return { sub: token, email: `${token}@test.com`, orgId: accounts.get(token)?.orgId ?? 'o1', role: 'EMPLOYEE', ...(version && { tv: Number(version) }) };
    },
  };
  const gateway = new EventsGateway(jwt as unknown as JwtService, { get: () => 'secret' } as unknown as ConfigService, prisma, sessions, plans as unknown as PlanService);
  gateway.server = { ...server, local: server } as unknown as Server;
  gateway.afterInit();

  const connect = (token?: string) => {
    const rooms = new Set<string>();
    const socket: FakeSocket = {
      data: {},
      rooms,
      disconnect: jest.fn(() => rooms.clear()),
      join: jest.fn((names: string | string[]) => { [names].flat().forEach((r) => rooms.add(r)); }),
      leave: jest.fn((name: string) => { rooms.delete(name); }),
      broadcast: { to: jest.fn(sender) },
    };
    sockets.push(socket);
    const client = Object.assign(socket, { handshake: { auth: { token }, headers: {} } }) as unknown as Socket;
    gateway.handleConnection(client);
    return { socket, client };
  };
  return { accounts, account, channel, directMessage, employee, plans, sessions, gateway, sent, connect };
}

describe('socket connections', () => {
  it('puts an active user in the room of their company and their own', async () => {
    const { connect } = setup();
    const { socket } = connect('me');
    await flush();
    expect([...socket.rooms]).toEqual(['org:o1', 'user:me']);
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  it.each([undefined, 'bad', 'deleted'])('refuses token %s', async (token) => {
    const { connect } = setup();
    const { socket } = connect(token);
    await flush();
    expect(socket.disconnect).toHaveBeenCalled();
    expect(socket.join).not.toHaveBeenCalled();
  });

  it('refuses a deactivated user, and one whose account cannot be checked', async () => {
    const { accounts, account, connect } = setup();
    accounts.set('me', { orgId: 'o1', isActive: false });
    const inactive = connect('me');
    await flush();
    account.findUnique.mockRejectedValueOnce(new Error('database down'));
    const unchecked = connect('colleague');
    await flush();
    for (const { socket } of [inactive, unchecked]) {
      expect(socket.disconnect).toHaveBeenCalled();
      expect(socket.join).not.toHaveBeenCalled();
    }
  });

  it('refuses a token from before a password change or sign-out, and takes the new one', async () => {
    const { accounts, connect } = setup();
    accounts.set('me', { orgId: 'o1', isActive: true, tokenVersion: 1 });
    const [older, unversioned, current] = [connect('me#0'), connect('me'), connect('me#1')];
    await flush();
    for (const { socket } of [older, unversioned]) {
      expect(socket.disconnect).toHaveBeenCalled();
      expect(socket.join).not.toHaveBeenCalled();
    }
    expect(current.socket.disconnect).not.toHaveBeenCalled();
  });

  it('refuses someone who still has to replace a temporary password', async () => {
    const { accounts, connect } = setup();
    accounts.set('me', { orgId: 'o1', isActive: true, mustChangePassword: true });
    const { socket } = connect('me');
    await flush();
    expect(socket.disconnect).toHaveBeenCalled();
    expect(socket.join).not.toHaveBeenCalled();
  });

  it('honours a channel:join sent before the account lookup finished', async () => {
    const { connect, gateway } = setup();
    const { socket, client } = connect('me');
    await gateway.handleChannelJoin(client, { channelId: 'open' });
    expect(socket.rooms.has('channel:open')).toBe(true);
  });

  it('leaves the channel when join and leave arrive together', async () => {
    const { connect, gateway } = setup();
    const { socket, client } = connect('me');
    await Promise.all([
      gateway.handleChannelJoin(client, { channelId: 'open' }),
      gateway.handleChannelLeave(client, { channelId: 'open' }),
    ]);
    expect(socket.rooms.has('channel:open')).toBe(false);
  });

  it('does not join a channel the user cannot see, or a malformed id', async () => {
    const { connect, gateway, channel } = setup();
    const { socket, client } = connect('me');
    await gateway.handleChannelJoin(client, { channelId: 'secret' });
    channel.findFirst.mockClear();
    await gateway.handleChannelJoin(client, { channelId: { not: '' } as unknown as string });
    await gateway.handleChannelJoin(client, undefined as unknown as { channelId: string });
    expect(channel.findFirst).not.toHaveBeenCalled();
    expect([...socket.rooms]).toEqual(['org:o1', 'user:me']);
  });
});

describe('deactivation', () => {
  it('drops sockets with an old token version and keeps the ones with the current one', async () => {
    const { accounts, sessions, connect } = setup();
    const [older, other] = [connect('me#0'), connect('colleague')];
    await flush();
    accounts.set('me', { orgId: 'o1', isActive: true, tokenVersion: 1 });
    sessions.invalidate('me');
    await flush();
    const current = connect('me#1');
    await flush();
    sessions.invalidate('me');
    await flush();
    expect(older.socket.disconnect).toHaveBeenCalled();
    expect(current.socket.disconnect).not.toHaveBeenCalled();
    expect(other.socket.disconnect).not.toHaveBeenCalled();
  });

  it('disconnects every socket of that user and nobody else', async () => {
    const { accounts, sessions, connect } = setup();
    const mine = [connect('me'), connect('me')];
    const other = connect('colleague');
    await flush();
    accounts.set('me', { orgId: 'o1', isActive: false });
    sessions.invalidate('me');
    await flush();
    for (const { socket } of mine) expect(socket.disconnect).toHaveBeenCalled();
    expect(other.socket.disconnect).not.toHaveBeenCalled();
  });

  it('keeps the connection on a role change', async () => {
    const { sessions, connect } = setup();
    const { socket } = connect('me');
    await flush();
    sessions.invalidate('me');
    await flush();
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  it('catches a deactivation that lands while the socket is connecting', async () => {
    const { accounts, account, sessions, connect } = setup();
    let finish: (row: unknown) => void = () => undefined;
    account.findUnique.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }) as never);
    const { socket } = connect('me');
    accounts.set('me', { orgId: 'o1', isActive: false });
    sessions.invalidate('me');
    finish({ isActive: true, tokenVersion: 0, mustChangePassword: false, role: 'EMPLOYEE' });
    await flush();
    expect(socket.disconnect).toHaveBeenCalled();
  });

  it('disconnects when the account cannot be rechecked', async () => {
    const { account, sessions, connect } = setup();
    const { socket } = connect('me');
    await flush();
    account.findUnique.mockRejectedValueOnce(new Error('database down'));
    sessions.invalidate('me');
    await flush();
    expect(socket.disconnect).toHaveBeenCalled();
  });
});

describe('call signals', () => {
  const candidate = {} as RTCIceCandidateInit;
  const sdp = {} as RTCSessionDescriptionInit;

  it.each([
    ['another company', { targetId: 'outsider', calleeId: 'outsider', callerId: 'outsider' }],
    ['an unknown user', { targetId: 'nobody', calleeId: 'nobody', callerId: 'nobody' }],
    ['a hidden channel', { channelId: 'secret', callerId: 'nobody' }],
    ['no target', { callerId: '' }],
  ])('sends nothing to %s', async (_name, target) => {
    const { connect, gateway, sent, directMessage } = setup();
    const { client } = connect('me');
    await gateway.handleCallInvite(client, { ...target, type: 'audio' });
    await gateway.handleCallAccepted(client, target);
    await gateway.handleCallAnswered(client, { channelId: 'secret', calleeId: 'colleague' });
    await gateway.handleCallRejected(client, { ...target, conversationId: 'dm1' });
    await gateway.handleCallOffer(client, { ...target, offer: sdp });
    await gateway.handleCallAnswer(client, { ...target, answer: sdp });
    await gateway.handleIceCandidate(client, { ...target, candidate });
    await gateway.handleCallEnd(client, { ...target, conversationId: 'dm1' });
    expect(sent).toEqual([]);
    expect(directMessage.create).not.toHaveBeenCalled();
  });

  it('reaches a colleague, keeps the offer ahead of its candidates and checks the target once', async () => {
    const { connect, gateway, sent, account } = setup();
    const { client } = connect('me');
    await Promise.all([
      gateway.handleCallOffer(client, { targetId: 'colleague', offer: sdp }),
      ...[1, 2, 3].map(() => gateway.handleIceCandidate(client, { targetId: 'colleague', candidate })),
    ]);
    expect(sent.map((s) => s.event)).toEqual(['call:offer', 'call:ice-candidate', 'call:ice-candidate', 'call:ice-candidate']);
    expect(sent[0]).toEqual({ room: 'user:colleague', event: 'call:offer', payload: { offer: {}, fromId: 'me' } });
    expect(account.findFirst).toHaveBeenCalledTimes(1);
  });

  it('checks a refused channel again, since the user may have been added meanwhile', async () => {
    const { connect, gateway, sent, channel } = setup();
    const { client } = connect('me');
    await gateway.handleCallOffer(client, { channelId: 'secret', offer: sdp });
    channel.findFirst.mockResolvedValueOnce({ id: 'secret' } as never);
    await gateway.handleCallOffer(client, { channelId: 'secret', offer: sdp });
    expect(sent).toEqual([{ room: 'channel:secret', event: 'call:offer', payload: { offer: {}, fromId: 'me', channelId: 'secret' } }]);
  });

  it('invites only the members of a private channel', async () => {
    const { connect, gateway, sent } = setup();
    const { client } = connect('me');
    await gateway.handleCallInvite(client, { channelId: 'mine', type: 'video' });
    expect(sent.map((s) => s.room)).toEqual(['user:me', 'user:colleague']);
  });

  it.each([['open', ['org:o1']], ['mine', ['user:me', 'user:colleague']]])('ends a call in channel "%s" for everyone it rang', async (channelId, rooms) => {
    const { connect, gateway, sent } = setup();
    const { client, socket } = connect('me');
    await gateway.handleCallEnd(client, { channelId });
    expect(sent).toEqual(rooms.map((room) => ({ room, event: 'call:end', payload: { fromId: 'me', channelId } })));
    expect(socket.broadcast.to).toHaveBeenCalledWith(rooms);
  });

  it.each([['open', ['org:o1']], ['mine', ['user:me', 'user:colleague']]])('says who answered in channel "%s" to everyone it rang', async (channelId, rooms) => {
    const { connect, gateway, sent } = setup();
    const { client, socket } = connect('me');
    await gateway.handleCallAnswered(client, { channelId, calleeId: 'colleague' });
    expect(sent).toEqual(rooms.map((room) => ({ room, event: 'call:answered', payload: { calleeId: 'colleague', fromId: 'me', channelId } })));
    expect(socket.broadcast.to).toHaveBeenCalledWith(rooms);
  });

  it('tells the caller which channel a decline is about', async () => {
    const { connect, gateway, sent } = setup();
    const { client } = connect('me');
    await gateway.handleCallRejected(client, { callerId: 'colleague', channelId: 'open' });
    await gateway.handleCallRejected(client, { callerId: 'colleague', channelId: 'secret' });
    expect(sent).toEqual([
      { room: 'user:me', event: 'call:handled', payload: { fromId: 'colleague', channelId: 'open' } },
      { room: 'user:colleague', event: 'call:rejected', payload: { calleeId: 'me', channelId: 'open' } },
    ]);
  });

  it.each([{ calleeId: 'colleague' }, { channelId: 'open' }])('names the caller from the database, not from the client: %j', async (target) => {
    const { connect, gateway, sent, employee } = setup();
    const { client } = connect('me');
    const faked = { ...target, type: 'audio' as const, callerName: 'The CEO' };
    await gateway.handleCallInvite(client, faked);
    employee.findFirst.mockResolvedValueOnce(null);
    await gateway.handleCallInvite(client, faked);
    expect(sent.map((s) => s.payload.callerName)).toEqual(['Real Name', 'me']);
  });

  it('refuses an invite that names a conversation of other people', async () => {
    const { connect, gateway, sent } = setup();
    const { client } = connect('me');
    await gateway.handleCallInvite(client, { calleeId: 'colleague', conversationId: 'dm2', type: 'audio' });
    expect(sent).toEqual([]);
    await gateway.handleCallInvite(client, { calleeId: 'colleague', conversationId: 'dm1', type: 'audio' });
    expect(sent).toHaveLength(1);
  });

  it('refuses a decline that names a conversation of other people', async () => {
    const { connect, gateway, sent, directMessage } = setup();
    const { client } = connect('me');
    await gateway.handleCallRejected(client, { callerId: 'colleague', conversationId: 'dm2' });
    expect(sent).toEqual([]);
    expect(directMessage.create).not.toHaveBeenCalled();
    await gateway.handleCallRejected(client, { callerId: 'colleague', conversationId: 'dm1' });
    expect(sent.map((s) => s.event)).toEqual(['call:handled', 'call:rejected', 'dm:new', 'dm:new']);
  });

  it('writes a declined call as a missed call from the caller', async () => {
    const { connect, gateway, directMessage } = setup();
    const { client } = connect('me');
    await gateway.handleCallRejected(client, { callerId: 'colleague', conversationId: 'dm1' });
    expect(directMessage.create.mock.calls[0][0].data).toMatchObject({ conversationId: 'dm1', senderId: 'colleague' });
  });

  it('ends the call but writes nothing into a conversation of other people', async () => {
    const { connect, gateway, sent, directMessage } = setup();
    const { client } = connect('me');
    await gateway.handleCallEnd(client, { targetId: 'colleague', conversationId: 'dm2', duration: 5 });
    expect(sent.map((s) => s.event)).toEqual(['call:end']);
    expect(directMessage.create).not.toHaveBeenCalled();
  });
});

describe('ringing in several tabs', () => {
  it('stops in the other tabs of whoever answers or declines', async () => {
    const { connect, gateway, sent } = setup();
    const { client, socket } = connect('me');
    await gateway.handleCallAccepted(client, { callerId: 'colleague' });
    await gateway.handleCallRejected(client, { callerId: 'colleague' });
    expect(socket.broadcast.to).toHaveBeenCalledTimes(2);
    expect(socket.broadcast.to).toHaveBeenCalledWith('user:me');
    expect(sent.filter((s) => s.event === 'call:handled')).toEqual(
      Array(2).fill({ room: 'user:me', event: 'call:handled', payload: { fromId: 'colleague', channelId: null } }),
    );
  });
});

describe('a connection lost during a call', () => {
  beforeEach(() => { jest.useFakeTimers({ doNotFake: ['setImmediate'] }); });
  afterEach(() => { jest.useRealTimers(); });

  async function drop(on: (gateway: EventsGateway, client: Socket) => Promise<void>, stillOpen = false) {
    const { connect, gateway, sent } = setup();
    const { client, socket } = connect('me');
    await on(gateway, client);
    if (stillOpen) { connect('me'); await flush(); }
    sent.length = 0;
    socket.rooms.clear();
    await gateway.handleDisconnect(client);
    expect(sent).toEqual([]);
    jest.advanceTimersByTime(RECONNECT_GRACE_MS);
    await flush();
    return sent;
  }
  const ended = (room: string, channelId?: string) => ({ room, event: 'call:end', payload: { fromId: 'me', lost: true, ...(channelId && { channelId }) } });

  it('ends the call for the person called, and for the caller when the callee goes', async () => {
    expect(await drop((g, c) => g.handleCallInvite(c, { calleeId: 'colleague', type: 'audio' }))).toEqual([ended('user:colleague')]);
    expect(await drop((g, c) => g.handleCallAccepted(c, { callerId: 'colleague' }))).toEqual([ended('user:colleague')]);
  });

  it('stops a channel ringing, or tells only the person who answered', async () => {
    expect(await drop((g, c) => g.handleCallInvite(c, { channelId: 'open', type: 'audio' }))).toEqual([ended('org:o1', 'open')]);
    expect(await drop(async (g, c) => {
      await g.handleCallInvite(c, { channelId: 'open', type: 'audio' });
      await g.handleCallAnswered(c, { channelId: 'open', calleeId: 'colleague' });
    })).toEqual([ended('user:colleague', 'open')]);
  });

  it('says nothing when the person is connected again, the call was over, or there was none', async () => {
    expect(await drop((g, c) => g.handleCallInvite(c, { calleeId: 'colleague', type: 'audio' }), true)).toEqual([]);
    expect(await drop(async (g, c) => {
      await g.handleCallInvite(c, { calleeId: 'colleague', type: 'audio' });
      await g.handleCallEnd(c, { targetId: 'colleague' });
    })).toEqual([]);
    expect(await drop(() => Promise.resolve())).toEqual([]);
  });

  it('says nothing about a call to another company', async () => {
    expect(await drop((g, c) => g.handleCallInvite(c, { calleeId: 'outsider', type: 'audio' }))).toEqual([]);
  });
});

describe('companies below PRO_MAX', () => {
  it('stay connected but cannot join channels or send call signals', async () => {
    const { connect, gateway, sent, plans, directMessage } = setup();
    plans.hasPlan.mockResolvedValue(false);
    const { socket, client } = connect('me');
    const [offer, answer, candidate] = [{} as RTCSessionDescriptionInit, {} as RTCSessionDescriptionInit, {} as RTCIceCandidateInit];
    await gateway.handleChannelJoin(client, { channelId: 'open' });
    for (const target of [{ targetId: 'colleague', calleeId: 'colleague' }, { channelId: 'open' }]) {
      await gateway.handleCallInvite(client, { ...target, type: 'audio' });
      await gateway.handleCallOffer(client, { ...target, offer });
      await gateway.handleCallAnswer(client, { ...target, answer });
      await gateway.handleIceCandidate(client, { ...target, candidate });
      await gateway.handleCallEnd(client, { ...target, conversationId: 'dm1' });
    }
    await gateway.handleCallAccepted(client, { callerId: 'colleague' });
    await gateway.handleCallAnswered(client, { channelId: 'open', calleeId: 'colleague' });
    await gateway.handleCallRejected(client, { callerId: 'colleague', conversationId: 'dm1' });

    expect(plans.hasPlan).toHaveBeenCalledWith('o1', 'PRO_MAX');
    expect(sent).toEqual([]);
    expect(directMessage.create).not.toHaveBeenCalled();
    expect([...socket.rooms]).toEqual(['org:o1', 'user:me']);
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  it('checks the plan again for each later message, and shares one check between messages sent together', async () => {
    const { connect, gateway, sent, plans } = setup();
    const { client } = connect('me');
    const send = () => gateway.handleIceCandidate(client, { targetId: 'colleague', candidate: {} });
    await Promise.all([send(), send()]);
    expect(plans.hasPlan).toHaveBeenCalledTimes(1);
    plans.hasPlan.mockResolvedValue(false);
    await send();
    expect(sent).toHaveLength(2);
  });
});
