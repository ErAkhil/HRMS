import { BadRequestException, ConflictException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { Prisma } from '@prisma/client';
import { OPEN, RINGING, RING_WINDOW_MS, MAX_CALL_SECONDS, callSeconds, endedStatus, staleCallUpdates } from './call-state.logic';
import type { CallType } from './call-stamp';

/**
 * Socket calls between two people are recorded in video_calls, so what is written into their chat comes from what
 * the server saw (who called, when it was answered), never from what a client claims. Several API servers share it.
 */

/** Ends the calls in `scope` that nobody ended: no job sweeps them, so this runs before they are read or replaced. */
export async function closeStaleCalls(prisma: PrismaService, scope: Prisma.VideoCallWhereInput) {
  for (const { where, data } of staleCallUpdates(new Date())) {
    await prisma.videoCall.updateMany({ where: { AND: [scope, where] }, data });
  }
}

/** A new ringing call from this user; an earlier one of theirs still ringing in this chat is given up. */
export async function recordRinging(prisma: PrismaService, caller: JwtPayload, conversationId: string, callType: CallType) {
  await closeStaleCalls(prisma, { orgId: caller.orgId, conversationId });
  await prisma.videoCall.updateMany({
    where: { orgId: caller.orgId, conversationId, initiatorId: caller.sub, status: { in: RINGING } },
    data: { status: 'MISSED', endedAt: new Date() },
  });
  await prisma.videoCall.create({
    data: { orgId: caller.orgId, conversationId, callType, initiatorId: caller.sub, status: 'RINGING' },
  });
}

/**
 * The person called answers or declines. Only a call that this caller started, in this chat, and that is still
 * ringing changes; returns false otherwise, so a made-up decline writes nothing.
 */
export async function recordAnswer(prisma: PrismaService, callee: JwtPayload, conversationId: string, callerId: string, outcome: 'ACCEPTED' | 'REJECTED') {
  if (callerId === callee.sub) return false;
  const now = new Date();
  const call = await prisma.videoCall.findFirst({
    where: {
      orgId: callee.orgId, conversationId, initiatorId: callerId, status: { in: RINGING },
      createdAt: { gt: new Date(now.getTime() - RING_WINDOW_MS) },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true },
  });
  if (!call) return false;
  const { count } = await prisma.videoCall.updateMany({
    where: { id: call.id, status: { in: RINGING } },
    data: outcome === 'ACCEPTED' ? { status: 'ACCEPTED', startedAt: now } : { status: 'REJECTED', endedAt: now },
  });
  return count === 1;
}

/**
 * Either person ends the open call of this chat. Returns who called and how long it lasted, measured by the server,
 * or null when there was no open call or the other side already ended it (so it is written once).
 */
export async function recordEnd(prisma: PrismaService, user: JwtPayload, conversationId: string) {
  await closeStaleCalls(prisma, { orgId: user.orgId, conversationId });
  const now = new Date();
  const call = await prisma.videoCall.findFirst({
    where: {
      orgId: user.orgId, conversationId, status: { in: OPEN },
      createdAt: { gt: new Date(now.getTime() - RING_WINDOW_MS - MAX_CALL_SECONDS * 1000) },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, status: true, startedAt: true, initiatorId: true },
  });
  if (!call) return null;
  const answered = call.status === 'ACCEPTED';
  const duration = answered ? callSeconds(call.startedAt, now) : 0;
  const { count } = await prisma.videoCall.updateMany({
    where: { id: call.id, status: call.status },
    data: { status: endedStatus(call.status), endedAt: now, durationSeconds: duration },
  });
  return count === 1 ? { initiatorId: call.initiatorId, duration, answered } : null;
}

/**
 * Answers a stored call through the REST API, only while it rings. A call between two people is answered once; a
 * channel call (`joinOpen`) can also be joined by further members once someone answered, until it ends.
 * Returns 'answered' for the first answer and 'joined' for a later member.
 */
export async function acceptStoredCall(prisma: PrismaService, call: { id: string; initiatorId: string }, userId: string, joinOpen = false) {
  if (call.initiatorId === userId) throw new BadRequestException('You cannot answer your own call');
  await closeStaleCalls(prisma, { id: call.id });
  const { count } = await prisma.videoCall.updateMany({
    where: { id: call.id, status: { in: RINGING } },
    data: { status: 'ACCEPTED', startedAt: new Date() },
  });
  if (count) return 'answered' as const;
  if (joinOpen && (await prisma.videoCall.count({ where: { id: call.id, status: 'ACCEPTED' } }))) return 'joined' as const;
  throw new ConflictException(joinOpen ? 'This call has ended' : 'This call was already answered or has ended');
}

/** Ends a stored call once; returns its length in seconds, or null when it had already ended. */
export async function endStoredCall(prisma: PrismaService, callId: string) {
  await closeStaleCalls(prisma, { id: callId });
  const now = new Date();
  const call = await prisma.videoCall.findFirst({ where: { id: callId, status: { in: OPEN } }, select: { status: true, startedAt: true } });
  if (!call) return null;
  const durationSeconds = call.status === 'ACCEPTED' ? callSeconds(call.startedAt, now) : 0;
  const { count } = await prisma.videoCall.updateMany({
    where: { id: callId, status: call.status },
    data: { status: endedStatus(call.status), endedAt: now, durationSeconds },
  });
  return count ? durationSeconds : null;
}
