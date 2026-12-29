import type { Prisma } from "@prisma/client";
import { endedStatus } from "../../src/events/call-state.logic";
import { HISTORY_START, dayKey, demoId, rng, type Ctx, type Emp, type Org } from "./context";
import { DM } from "./comms-text";
import { addMinutes, addSeconds, fill, hrDesk, insertAll, isOriginal, storyDays, workTime, type Rng, type Tally } from "./comms-util";

type Pair = { key: string; a: Emp; b: Emp; u1: string; u2: string };

function pairsFor(org: Org, r: Rng): Pair[] {
  const pairs = new Map<string, Pair>();
  const add = (a: Emp, b: Emp) => {
    if (a.userId === b.userId) return;
    const [u1, u2] = [a.userId, b.userId].sort((x, y) => x.localeCompare(y));
    const key = `${u1}|${u2}`;
    if (!pairs.has(key)) pairs.set(key, { key, a, b, u1, u2 });
  };
  const byId = new Map(org.employees.map((e) => [e.id, e]));
  for (const e of org.employees) {
    const manager = e.managerId ? byId.get(e.managerId) : undefined;
    if (manager) add(e, manager);
  }
  for (let i = 0; i < Math.ceil(org.employees.length * 0.7); i++) add(r.pick(org.employees), r.pick(org.employees));
  for (const hr of org.hr) for (const e of r.some(org.employees, 3)) add(e, hr);
  const inPair = new Set([...pairs.values()].flatMap((p) => [p.a.id, p.b.id]));
  for (const e of org.employees.filter((x) => isOriginal(x) && !inPair.has(x.id))) {
    const other = [...hrDesk(org), ...org.employees].find((x) => x.id !== e.id);
    if (other) add(e, other);
  }
  return [...pairs.values()];
}

type Dm = Prisma.DirectMessageCreateManyInput & { createdAt: Date };

/** Direct chats between colleagues, with calls between them and the call notes the app writes into the chat. */
export async function fillDirect(ctx: Ctx, org: Org, tally: Tally) {
  const r = rng(`comms-dms-${org.id}`);
  const now = new Date();
  const pairs = pairsFor(org, r);
  const allDays = storyDays(org);

  await ctx.db.directConversation.createMany({
    data: pairs.map((p) => {
      const since = [dayKey(p.a.startDate), dayKey(p.b.startDate), HISTORY_START].sort().pop() as string;
      return { id: demoId("dc", org.slug, p.u1, p.u2), orgId: org.id, user1Id: p.u1, user2Id: p.u2, createdAt: workTime(rng(`comms-dc-${p.key}`), since, 9 * 60 + 30, 10 * 60) };
    }),
    skipDuplicates: true,
  }).then((res) => tally.add("direct conversations", res.count));

  const stored = await ctx.db.directConversation.findMany({ where: { orgId: org.id, OR: pairs.map((p) => ({ user1Id: p.u1, user2Id: p.u2 })) }, select: { id: true, user1Id: true, user2Id: true } });
  const convoOf = new Map(stored.map((c) => [`${c.user1Id}|${c.user2Id}`, c.id]));

  const messages: Dm[] = [];
  const calls: Prisma.VideoCallCreateManyInput[] = [];
  const callPeople: Prisma.CallParticipantCreateManyInput[] = [];

  for (const p of pairs) {
    const rp = rng(`comms-dm-${org.id}-${p.key}`);
    const conversationId = convoOf.get(p.key);
    if (!conversationId) continue;
    const days = allDays.filter((d) => d >= dayKey(p.a.startDate) && d >= dayKey(p.b.startDate));
    if (!days.length) continue;
    const sessions = rp.some(days, rp.int(2, 7)).sort();
    const own: Dm[] = [];
    sessions.forEach((day, s) => {
      const script = rp.pick(DM);
      const people = rp.chance(0.5) ? [p.a, p.b] : [p.b, p.a];
      let t = workTime(rp, day, 9 * 60 + 45, 18 * 60);
      script.forEach(([who, text], i) => {
        if (i) t = addSeconds(t, rp.int(30, 600));
        own.push({
          id: demoId("dm", org.slug, p.u1, p.u2, s, i), conversationId, senderId: people[who % 2].userId,
          content: fill(text, people.map((e) => e.firstName)), readAt: addMinutes(t, rp.int(1, 40)), createdAt: t,
        });
      });
    });

    for (let n = 0; n < (rp.chance(0.6) ? rp.int(1, 3) : 0); n++) {
      const day = rp.pick(days);
      const [caller, callee] = rp.chance(0.5) ? [p.a, p.b] : [p.b, p.a];
      const id = demoId("dmcall", org.slug, p.u1, p.u2, n);
      const rang = workTime(rp, day, 10 * 60, 18 * 60);
      const roll = rp.next();
      const answered = roll < 0.6;
      const rejected = !answered && roll < 0.75;
      const answeredAt = addSeconds(rang, rp.int(4, 20));
      const seconds = rp.int(1, 35) * 60 + rp.int(0, 59);
      const endedAt = answered ? addSeconds(answeredAt, seconds) : addSeconds(rang, rejected ? rp.int(3, 15) : 45);
      if (endedAt > now) continue;
      const callType = rp.chance(0.45) ? "video" : "audio";
      calls.push({
        id, orgId: org.id, callType, status: rejected ? "REJECTED" : endedStatus(answered ? "ACCEPTED" : "RINGING"), initiatorId: caller.userId,
        conversationId, startedAt: answered ? answeredAt : null, endedAt, durationSeconds: rejected ? null : answered ? seconds : 0, createdAt: rang,
      });
      callPeople.push({ id: demoId("callp", id, caller.id), callId: id, userId: caller.userId, joinedAt: rang, leftAt: endedAt });
      if (answered) callPeople.push({ id: demoId("callp", id, callee.id), callId: id, userId: callee.userId, joinedAt: answeredAt, leftAt: endedAt });
      own.push({
        id: demoId("dmstamp", id), conversationId, senderId: caller.userId, createdAt: endedAt, readAt: addMinutes(endedAt, rp.int(1, 90)),
        content: JSON.stringify({ __call__: true, callType, status: answered ? "ended" : "missed", duration: answered ? seconds : 0 }),
      });
    }

    own.sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime());
    const visible = own.filter((m) => m.createdAt < now);
    if (rp.chance(0.3) && visible.length) {
      const lastSender = visible[visible.length - 1].senderId;
      for (let i = visible.length - 1; i >= 0 && visible[i].senderId === lastSender; i--) visible[i] = { ...visible[i], readAt: null };
    }
    messages.push(...visible.map((m) => (m.readAt && m.readAt > now ? { ...m, readAt: null } : m)));
  }

  tally.add("direct messages", await insertAll(messages, (data) => ctx.db.directMessage.createMany({ data, skipDuplicates: true })));
  tally.add("direct calls", await insertAll(calls, (data) => ctx.db.videoCall.createMany({ data, skipDuplicates: true })));
  tally.add("call participants", await insertAll(callPeople, (data) => ctx.db.callParticipant.createMany({ data, skipDuplicates: true })));
}
