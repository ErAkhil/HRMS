import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JobRunner } from '../jobs/job-runner.service';
import { EventsGateway } from './events.gateway';
import { OPEN } from './call-state.logic';
import { SWEEP_BATCH, type SweepOutcome, needsPresence, sweepCandidates, sweepOutcome } from './call-sweep.logic';
import { callTypeOf, writeCallStamp } from './call-stamp';

const CALL_SELECT = {
  id: true,
  orgId: true,
  status: true,
  createdAt: true,
  startedAt: true,
  initiatorId: true,
  callType: true,
  channelId: true,
  conversation: { select: { id: true, user1Id: true, user2Id: true } },
  participants: { select: { userId: true, leftAt: true } },
} satisfies Prisma.VideoCallSelect;

type OpenCall = Prisma.VideoCallGetPayload<{ select: typeof CALL_SELECT }>;

/**
 * Ends calls nobody hung up (both browsers gone, a server restarted), the way a hang-up does: status, end time and
 * length, the call written into the chat, and the end told to anyone still connected. Calls are also closed lazily
 * when next touched (`closeStaleCalls`), but that writes nothing into the chat.
 */
@Injectable()
export class CallSweepService {
  private readonly logger = new Logger(CallSweepService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
    private readonly jobs: JobRunner,
  ) {}

  @Cron('*/2 * * * *')
  async sweep() {
    await this.jobs.run('stale-calls', 1, async () => {
      const closed = await this.closeStale(new Date());
      if (closed) this.logger.log(`Closed ${closed} stale call(s)`);
    });
  }

  async closeStale(now: Date) {
    const calls = await this.prisma.videoCall.findMany({
      where: { AND: [{ status: { in: OPEN } }, sweepCandidates(now)] },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: SWEEP_BATCH,
      select: CALL_SELECT,
    });
    let closed = 0;
    for (const call of calls) {
      const done = await this.close(call, now).catch((err: unknown) => {
        this.logger.warn(`Could not close call ${call.id}: ${err instanceof Error ? err.message : String(err)}`);
        return false;
      });
      if (done) closed++;
    }
    return closed;
  }

  private async close(call: OpenCall, now: Date) {
    const people = peopleOf(call);
    const connected = needsPresence(call, now) ? await this.anyoneConnected(people) : false;
    const outcome = sweepOutcome(call, now, connected);
    if (!outcome) return false;

    // Guarded on the status read, so a hang-up or another run in between wins and this writes and tells nothing.
    const { count } = await this.prisma.videoCall.updateMany({
      where: { id: call.id, status: call.status },
      data: { status: outcome.status, endedAt: now, durationSeconds: outcome.durationSeconds },
    });
    if (!count) return false;
    await this.prisma.callParticipant.updateMany({ where: { callId: call.id, leftAt: null }, data: { leftAt: now } });
    await this.tellEnded(call, people, outcome);
    return true;
  }

  /** Someone with any open tab counts as still on the call; their own browser ends it, or the 12 h cap does. */
  private async anyoneConnected(people: string[]) {
    if (!people.length) return false;
    try {
      return (await this.events.server.in(people.map((id) => `user:${id}`)).fetchSockets()).length > 0;
    } catch {
      return true;
    }
  }

  private async tellEnded(call: OpenCall, people: string[], outcome: SweepOutcome) {
    const ended = { callId: call.id, endedBy: null, durationSeconds: outcome.durationSeconds };
    if (call.channelId) {
      this.events.server.to(`channel:${call.channelId}`).emit('call:ended', ended);
      return;
    }
    const convo = call.conversation;
    if (!convo) return;
    // Calls started through the REST API have participant rows; the web's socket calls don't, and get the socket signal and chat entry.
    if (call.participants.length) {
      for (const id of people) this.events.emitToUser(id, 'call:ended', ended);
      return;
    }
    const [a, b] = [convo.user1Id, convo.user2Id];
    this.events.emitToUser(a, 'call:end', { fromId: b });
    this.events.emitToUser(b, 'call:end', { fromId: a });
    const otherId = call.initiatorId === a ? b : a;
    const message = await writeCallStamp(this.prisma, { sub: call.initiatorId, orgId: call.orgId }, {
      conversationId: convo.id,
      otherId,
      senderId: call.initiatorId,
      callType: callTypeOf(call.callType),
      duration: outcome.durationSeconds,
      answered: outcome.status === 'COMPLETED',
    });
    if (!message) return;
    this.events.emitToUser(call.initiatorId, 'dm:new', message);
    this.events.emitToUser(otherId, 'dm:new', message);
  }
}

function peopleOf(call: OpenCall): string[] {
  if (call.conversation) return [call.conversation.user1Id, call.conversation.user2Id];
  const still = call.participants.filter((p) => !p.leftAt).map((p) => p.userId);
  return still.length ? still : call.participants.map((p) => p.userId);
}
