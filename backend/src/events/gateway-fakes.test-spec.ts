// Shared fakes for the gateway specs. Named *-spec.ts so the build leaves it out, but not *.spec.ts so jest does not run it alone.
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { Server, Socket } from 'socket.io';
import { SessionStateService } from '../auth/session-state.service';
import { RevokedSessionsService } from '../auth/revoked-sessions.service';
import type { PlanService } from '../plan/plan.service';
import { RedisService } from '../redis/redis.service';
import type { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from './events.gateway';

// A small stand-in for video_calls: enough to follow a call from ringing to its end, stale ones included.
export type FakeCall = { id: string; orgId: string; conversationId?: string; channelId?: string; initiatorId: string; status: string; startedAt: Date | null; createdAt: Date };
// Relations the REST services filter on; these fakes leave that check to the services' own specs.
const RELATIONS = ['conversation', 'channel', 'participants'];
type Where = Record<string, unknown>;

function fits(value: unknown, cond: unknown): boolean {
  if (cond === null) return value === null;
  if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
    const { in: list, lt, gt } = cond as { in?: unknown[]; lt?: Date; gt?: Date };
    if (list) return list.includes(value);
    if (lt) return value instanceof Date && value < lt;
    if (gt) return value instanceof Date && value > gt;
  }
  return value === cond;
}

function matches(call: FakeCall, where: Where): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'AND') return (cond as Where[]).every((w) => matches(call, w));
    if (key === 'OR') return (cond as Where[]).some((w) => matches(call, w));
    if (RELATIONS.includes(key)) return true;
    return fits((call as unknown as Where)[key], cond);
  });
}

export function fakeVideoCalls() {
  const calls: FakeCall[] = [];
  const videoCall = {
    create: jest.fn(({ data }: { data: FakeCall }) => {
      const row = { ...data, id: `call${calls.length + 1}`, startedAt: null, createdAt: new Date() };
      calls.push(row);
      return Promise.resolve(row);
    }),
    count: jest.fn(({ where }: { where: Where }) => Promise.resolve(calls.filter((c) => matches(c, where)).length)),
    findFirst: jest.fn(({ where }: { where: Where }) => Promise.resolve([...calls].reverse().find((c) => matches(c, where)) ?? null)),
    updateMany: jest.fn(({ where, data }: { where: Where; data: Partial<FakeCall> }) => {
      const hit = calls.filter((c) => matches(c, where));
      hit.forEach((c) => Object.assign(c, data));
      return Promise.resolve({ count: hit.length });
    }),
  };
  return { calls, videoCall };
}

export const flush = () => new Promise((resolve) => setImmediate(resolve));
const asJson = (value: unknown) => JSON.stringify(value);

export type FakeSocket = { data: object; rooms: Set<string>; disconnect: jest.Mock; join: jest.Mock; leave: jest.Mock; broadcast: { to: jest.Mock } };

export function setup() {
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
  const { calls, videoCall } = fakeVideoCalls();
  const plans = { hasPlan: jest.fn().mockResolvedValue(true) };
  const session = { findUnique: jest.fn().mockResolvedValue(null) };
  const prisma = {
    user: account, session, channel, directConversation, directMessage, employee, videoCall,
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
  const revoked = new RevokedSessionsService({ get: () => undefined } as unknown as ConfigService, prisma, new RedisService());
  const jwt = {
    verify: (raw: string) => {
      // "me#1@s1": user, token version, sign-in id.
      const [head, sid] = raw.split('@');
      const [token, version] = head.split('#');
      if (token === 'bad') throw new Error('invalid token');
      return { sub: token, email: `${token}@test.com`, orgId: accounts.get(token)?.orgId ?? 'o1', role: 'EMPLOYEE', ...(version && { tv: Number(version) }), ...(sid && { sid }) };
    },
  };
  const gateway = new EventsGateway(jwt as unknown as JwtService, { get: () => 'secret' } as unknown as ConfigService, prisma, sessions, plans as unknown as PlanService, revoked);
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
  return { accounts, account, channel, directMessage, employee, plans, sessions, revoked, gateway, sent, connect, calls };
}
