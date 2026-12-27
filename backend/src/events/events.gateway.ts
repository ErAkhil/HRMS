import { WebSocketGateway, WebSocketServer, SubscribeMessage, ConnectedSocket, MessageBody } from '@nestjs/websockets';
import type { OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit } from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { SessionStateService } from '../auth/session-state.service';
import { PlanService } from '../plan/plan.service';
import { RevokedSessionsService } from '../auth/revoked-sessions.service';
import { endIfGone, socketCall, type SocketCall } from './call-drop';
import { callerNameOf, channelCallAudience } from './call-people';
import { callTypeOf, findConversation, writeCallStamp, type CallType } from './call-stamp';
import { recordAnswer, recordEnd, recordRinging } from './call-record';
import { dropRevoked } from './drop-revoked';
import { dropSession, sessionAccepted } from './session-check';
import { startSocketRecheck } from './socket-recheck';
import { isId, SocketReach, type SignalTarget } from './socket-reach';
import { verifySocketToken } from './socket-token';
import { forgetOnLeave } from './socket-forget';
import { tooManyInvites } from './call-invite-limit';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

type SocketSession = { user: JwtPayload; reach: SocketReach; call?: SocketCall; planCheck?: Promise<boolean>; invites?: number[] };

const corsOrigins = () => (process.env.CORS_ORIGIN ?? 'http://localhost:3000').split(',').map(o => o.trim());

@WebSocketGateway({
  cors: {
    // Read per request: this decorator runs at import, before ConfigModule has loaded .env.
    origin: (_origin: string | undefined, done: (err: Error | null, origin?: string[]) => void) => done(null, corsOrigins()),
    credentials: true,
  },
})
export class EventsGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(EventsGateway.name);
  private readonly connections = new WeakMap<Socket, Promise<SocketSession | null>>();

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionStateService,
    private readonly plans: PlanService,
    private readonly revokedSessions: RevokedSessionsService,
  ) {}

  afterInit() {
    this.sessions.onInvalidate((userIds) => {
      for (const id of userIds) void dropRevoked(this.server, this.sessions, this.logger, id);
    });
    this.revokedSessions.onRevoke((session) => void dropSession(this.server, this.logger, session));
    startSocketRecheck(this.server, this.sessions, this.logger);
    forgetOnLeave(this.server, (socket) => this.connections.get(socket));
  }

  /** Messages can arrive while the account is still being looked up, so handlers wait on the stored promise. */
  handleConnection(client: Socket) {
    const connection = this.authenticate(client).catch((err: unknown) => {
      this.logger.warn(`Socket refused: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    });
    this.connections.set(client, connection);
    void connection.then((session) => {
      if (!session) client.disconnect(true);
    });
  }

  private async authenticate(client: Socket): Promise<SocketSession | null> {
    const user = verifySocketToken(client, this.jwt, this.config);
    if (!user || !(await sessionAccepted(this.sessions, this.revokedSessions, user))) return null;

    client.data = { sub: user.sub, tv: user.tv, sid: user.sid };
    await client.join([`org:${user.orgId}`, `user:${user.sub}`]);
    // A deactivation, password change or sign-out during the lookup above found no socket in the user's room to disconnect.
    if (!(await sessionAccepted(this.sessions, this.revokedSessions, user))) return null;
    return { user, reach: new SocketReach(this.prisma, user) };
  }

  async handleDisconnect(client: Socket) {
    const session = await this.connections.get(client);
    if (session?.call) endIfGone(this.server, this.prisma, this.logger, session.user, session.call);
  }

  @SubscribeMessage('ping')
  handlePing(@ConnectedSocket() client: Socket, @MessageBody() data: unknown) {
    client.emit('pong', data);
  }

  // ─── Channel management ──────────────────────────────────────────────────────

  @SubscribeMessage('channel:join')
  async handleChannelJoin(@ConnectedSocket() client: Socket, @MessageBody() data: { channelId: string }) {
    const session = await this.chatSessionOf(client);
    const room = await session?.reach.room({ channelId: data?.channelId });
    if (room) await client.join(room);
  }

  @SubscribeMessage('channel:leave')
  async handleChannelLeave(@ConnectedSocket() client: Socket, @MessageBody() data: { channelId: string }) {
    // Wait for a join sent just before this one, or it would land after the leave.
    const session = await this.chatSessionOf(client);
    if (!isId(data?.channelId)) return;
    await session?.reach.room({ channelId: data.channelId });
    await client.leave(`channel:${data.channelId}`);
  }

  // ─── Call signaling ──────────────────────────────────────────────────────────

  @SubscribeMessage('call:invite')
  async handleCallInvite(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { calleeId?: string; channelId?: string; conversationId?: string; type: CallType },
  ) {
    const session = await this.chatSessionOf(client);
    if (!session || !data || tooManyInvites(session)) return;
    const caller = session.user;
    const type = callTypeOf(data.type);

    if (data.calleeId) {
      const room = await session.reach.room({ targetId: data.calleeId });
      if (!room) return;
      const conversation = data.conversationId ? await findConversation(this.prisma, data.conversationId, caller, data.calleeId) : null;
      if (data.conversationId && !conversation) return;
      if (conversation) await this.quietly(() => recordRinging(this.prisma, caller, conversation.id, type));
      session.call = socketCall(data.calleeId, null);
      const callerName = await callerNameOf(this.prisma, caller);
      this.server.to(room).emit('call:invite', { callerId: caller.sub, callerName, type, conversationId: data.conversationId });
      return;
    }

    const audience = await channelCallAudience(this.prisma, caller, data.channelId);
    if (!audience) return;
    const { rooms, channelId, channelName } = audience;
    session.call = socketCall(null, channelId);
    const callerName = await callerNameOf(this.prisma, caller);
    client.broadcast.to(rooms).emit('call:invite', { callerId: caller.sub, callerName, type, channelId, channelName });
  }

  @SubscribeMessage('call:accepted')
  async handleCallAccepted(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { callerId: string; conversationId?: string; channelId?: string },
  ) {
    const session = await this.chatSessionOf(client);
    const room = await session?.reach.room({ targetId: data?.callerId });
    if (!session || !room) return;
    if (data.channelId && !(await session.reach.room({ channelId: data.channelId }))) return;
    const conversation = data.conversationId ? await findConversation(this.prisma, data.conversationId, session.user, data.callerId) : null;
    if (data.conversationId && !conversation) return;
    if (conversation) await this.quietly(() => recordAnswer(this.prisma, session.user, conversation.id, data.callerId, 'ACCEPTED'));

    session.call = socketCall(data.callerId, data.channelId);
    this.stopOwnRinging(client, session.user, data);
    this.server.to(room).emit('call:accepted', {
      calleeId: session.user.sub,
      conversationId: data.conversationId ?? null,
      channelId: data.channelId ?? null,
    });
  }

  @SubscribeMessage('call:rejected')
  async handleCallRejected(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { callerId: string; conversationId?: string; channelId?: string; callType?: CallType },
  ) {
    const session = await this.chatSessionOf(client);
    const room = await session?.reach.room({ targetId: data?.callerId });
    if (!session || !room) return;
    if (data.channelId && !(await session.reach.room({ channelId: data.channelId }))) return;
    const conversation = data.conversationId ? await findConversation(this.prisma, data.conversationId, session.user, data.callerId) : null;
    if (data.conversationId && !conversation) return;

    this.stopOwnRinging(client, session.user, data);
    this.server.to(room).emit('call:rejected', { calleeId: session.user.sub, channelId: data.channelId ?? null });
    // Written only for a call this caller really started and that was still ringing, so nobody can plant one.
    if (conversation && (await this.quietly(() => recordAnswer(this.prisma, session.user, conversation.id, data.callerId, 'REJECTED')))) {
      const { callerId } = data;
      await this.stampCall(session.user, { conversationId: conversation.id, otherId: callerId, senderId: callerId, callType: callTypeOf(data.callType), duration: 0, answered: false });
    }
  }

  /** The caller of a channel says who got the call, so it stops ringing for everyone else. */
  @SubscribeMessage('call:answered')
  async handleCallAnswered(@ConnectedSocket() client: Socket, @MessageBody() data: { channelId: string; calleeId: string }) {
    if (!isId(data?.calleeId)) return;
    const session = await this.connections.get(client);
    if (session?.call) session.call = socketCall(data.calleeId, data.channelId);
    await this.tellChannel(client, 'call:answered', data.channelId, { calleeId: data.calleeId });
  }

  @SubscribeMessage('call:offer')
  handleCallOffer(@ConnectedSocket() client: Socket, @MessageBody() data: SignalTarget & { offer: RTCSessionDescriptionInit }) {
    return this.relay(client, 'call:offer', data, { offer: data?.offer });
  }

  @SubscribeMessage('call:answer')
  handleCallAnswer(@ConnectedSocket() client: Socket, @MessageBody() data: SignalTarget & { answer: RTCSessionDescriptionInit }) {
    return this.relay(client, 'call:answer', data, { answer: data?.answer });
  }

  @SubscribeMessage('call:ice-candidate')
  handleIceCandidate(@ConnectedSocket() client: Socket, @MessageBody() data: SignalTarget & { candidate: RTCIceCandidateInit }) {
    return this.relay(client, 'call:ice-candidate', data, { candidate: data?.candidate });
  }

  @SubscribeMessage('call:end')
  async handleCallEnd(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { targetId?: string; channelId?: string; conversationId?: string; callType?: CallType; duration?: number },
  ) {
    const session = await this.connections.get(client);
    if (session) session.call = undefined;
    if (!data?.targetId) {
      await this.tellChannel(client, 'call:end', data?.channelId);
      return;
    }
    const user = await this.relay(client, 'call:end', data, {});
    if (!user || !data.conversationId) return;
    const { targetId } = data;
    const conversation = await findConversation(this.prisma, data.conversationId, user, targetId);
    // The client's duration is ignored: the server knows when the call was answered.
    const ended = conversation && (await this.quietly(() => recordEnd(this.prisma, user, conversation.id)));
    if (!conversation || !ended) return;
    await this.stampCall(user, { conversationId: conversation.id, otherId: targetId, senderId: ended.initiatorId, callType: callTypeOf(data.callType), duration: ended.duration, answered: ended.answered });
  }

  // ─── Emit helpers ────────────────────────────────────────────────────────────

  emitToOrg(orgId: string, event: string, payload: unknown) {
    this.server.to(`org:${orgId}`).emit(event, payload);
  }

  emitToUser(userId: string, event: string, payload: unknown) {
    this.server.to(`user:${userId}`).emit(event, payload);
  }

  /** Takes every open tab of someone who left a channel out of its room, on every server. */
  removeFromChannel(userId: string, channelId: string) {
    this.server.in(`user:${userId}`).socketsLeave(`channel:${channelId}`);
  }

  // ─── Private helpers ─────────────────────────────────────────────────────────

  /**
   * Chat and calls are sold with PRO_MAX, but the socket itself serves every plan, so the plan is checked per event.
   * Messages arriving together share one check, or a candidate could overtake its offer.
   */
  private async chatSessionOf(client: Socket): Promise<SocketSession | null> {
    const session = await this.connections.get(client);
    if (!session) return null;
    session.planCheck ??= this.plans.hasPlan(session.user.orgId, 'PRO_MAX').finally(() => { session.planCheck = undefined; });
    return (await session.planCheck) ? session : null;
  }

  /** Every open tab rings, so the ones where the person did not answer or decline have to stop. */
  private stopOwnRinging(client: Socket, user: JwtPayload, { callerId, channelId }: { callerId: string; channelId?: string }) {
    client.broadcast.to(`user:${user.sub}`).emit('call:handled', { fromId: callerId, channelId: channelId ?? null });
  }

  /** Tells everyone the invite could have reached, whether they are on the call or it is still ringing. */
  private async tellChannel(client: Socket, event: string, channelId: unknown, payload: Record<string, unknown> = {}) {
    const session = await this.chatSessionOf(client);
    const audience = session && (await channelCallAudience(this.prisma, session.user, channelId));
    if (!audience) return;
    client.broadcast.to(audience.rooms).emit(event, { ...payload, fromId: session.user.sub, channelId: audience.channelId });
  }

  /** Forwards a call signal to a colleague or a channel; returns the sender, or null when the target is out of reach. */
  private async relay(client: Socket, event: string, target: SignalTarget, payload: Record<string, unknown>): Promise<JwtPayload | null> {
    const session = await this.chatSessionOf(client);
    const room = await session?.reach.room({ targetId: target?.targetId, channelId: target?.channelId });
    if (!session || !room) return null;

    this.server.to(room).emit(event, {
      ...payload,
      fromId: session.user.sub,
      ...(room.startsWith('channel:') && { channelId: target.channelId }),
    });
    return session.user;
  }

  private quietly<T>(write: () => Promise<T>): Promise<T | null> {
    return write().catch((err: unknown) => {
      this.logger.warn(`Call not recorded: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    });
  }

  private async stampCall(user: JwtPayload, stamp: Parameters<typeof writeCallStamp>[2]) {
    const message = await this.quietly(() => writeCallStamp(this.prisma, user, stamp));
    if (!message) return;
    this.emitToUser(user.sub, 'dm:new', message);
    this.emitToUser(stamp.otherId, 'dm:new', message);
  }
}
