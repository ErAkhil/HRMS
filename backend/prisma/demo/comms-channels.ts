import type { Prisma } from "@prisma/client";
import { channelSlug, publicNameFor } from "../../src/collaboration/channel-name.logic";
import { HISTORY_START, addDays, at, dayKey, demoId, rng, type Ctx, type Emp, type Org } from "./context";
import { GENERAL, HR_OPS, LEADERSHIP, RANDOM, deptScripts, type Script } from "./comms-text";
import { addMinutes, addSeconds, fill, hrDesk, insertAll, joinedBy, storyDays, workTime, type Rng, type Tally } from "./comms-util";

type Plan = { key: string; name: string; isPrivate: boolean; creator: Emp; members: Emp[]; scripts: Script[]; chance: number; calls: number };

const RESERVED = new Set(["general", "random"]);

const unique = (list: Emp[]) => [...new Map(list.map((e) => [e.id, e])).values()];

function plansFor(org: Org, r: Rng): Plan[] {
  const admin = org.admin;
  const plans: Plan[] = [
    { key: "general", name: "general", isPrivate: false, creator: admin, members: org.employees, scripts: GENERAL, chance: 0.45, calls: 0 },
    { key: "random", name: "random", isPrivate: false, creator: admin, members: unique([admin, ...r.some(org.employees, Math.ceil(org.employees.length * 0.7))]), scripts: RANDOM, chance: 0.3, calls: 0 },
  ];
  for (const d of org.departments) {
    const name = channelSlug(d.name);
    const members = org.employees.filter((e) => e.departmentId === d.id);
    if (!name || RESERVED.has(name) || members.length < 2) continue;
    const lead = members.find((e) => e.role === "MANAGER") ?? members[0];
    plans.push({ key: `dept-${d.id}`, name, isPrivate: false, creator: lead, members: unique([lead, ...members]), scripts: deptScripts(d.name), chance: 0.5, calls: 4 });
  }
  const leaders = unique([admin, ...org.hr, ...org.managers]);
  if (leaders.length >= 2) plans.push({ key: "leadership", name: "leadership", isPrivate: true, creator: admin, members: leaders, scripts: LEADERSHIP, chance: 0.18, calls: 3 });
  const hrOps = unique([admin, ...hrDesk(org)]);
  if (hrOps.length >= 2) plans.push({ key: "hr-ops", name: "hr-ops", isPrivate: true, creator: hrOps[hrOps.length - 1], members: hrOps, scripts: HR_OPS, chance: 0.18, calls: 0 });
  return plans;
}

type Msg = Prisma.MessageCreateManyInput & { id: string; createdAt: Date; senderId: string };

function conversation(r: Rng, script: Script, people: Emp[], start: Date, idOf: (i: number) => string): Msg[] {
  const speakers = r.some(people, 3);
  const names = speakers.map((s) => s.firstName);
  let t = start;
  return script.map(([who, text], i) => {
    if (i) t = addSeconds(t, r.int(40, 420));
    const sender = speakers[who % speakers.length];
    return { id: idOf(i), channelId: "", senderId: sender.userId, content: fill(text, names), isEdited: r.chance(0.04), createdAt: t };
  });
}

/** Channels, members, conversations, read markers and channel calls for one PRO MAX company. */
export async function fillChannels(ctx: Ctx, org: Org, tally: Tally) {
  const r = rng(`comms-channels-${org.id}`);
  const now = new Date();
  const created = at(addDays(HISTORY_START, -21), "10:15");
  const plans = plansFor(org, r);

  const channelRows: Prisma.ChannelCreateManyInput[] = plans.map((p) => ({
    id: demoId("ch", org.slug, p.key), orgId: org.id, name: p.name, publicName: publicNameFor(p.name, p.isPrivate),
    isPrivate: p.isPrivate, createdBy: p.creator.userId, createdAt: created,
  }));
  tally.add("channels", await insertAll(channelRows, (data) => ctx.db.channel.createMany({ data, skipDuplicates: true })));

  // A public name already taken by an existing channel means that channel is used instead.
  const stored = await ctx.db.channel.findMany({
    where: { orgId: org.id, OR: [{ id: { in: channelRows.map((c) => c.id as string) } }, { publicName: { in: plans.filter((p) => !p.isPrivate).map((p) => p.name) } }] },
    select: { id: true, publicName: true, createdAt: true },
  });
  const channelOf = (p: Plan) => stored.find((c) => (p.isPrivate ? c.id === demoId("ch", org.slug, p.key) : c.publicName === p.name));

  const days = storyDays(org);
  const participants: Prisma.ChannelParticipantCreateManyInput[] = [];
  const messages: Msg[] = [];
  const calls: Prisma.VideoCallCreateManyInput[] = [];
  const callPeople: Prisma.CallParticipantCreateManyInput[] = [];

  for (const p of plans) {
    const channel = channelOf(p);
    if (!channel) continue;
    const own: Msg[] = [];
    for (const day of days) {
      const rd = rng(`comms-msg-${org.id}-${p.key}-${day}`);
      if (!rd.chance(p.chance)) continue;
      const present = p.members.filter((e) => joinedBy(e, day));
      if (present.length < 2) continue;
      const start = workTime(rd, day, 9 * 60 + 40, 17 * 60 + 30);
      const lines = conversation(rd, rd.pick(p.scripts), present, start, (i) => demoId("msg", org.slug, p.key, day, i));
      own.push(...lines.filter((m) => m.createdAt < now).map((m) => ({ ...m, channelId: channel.id })));
    }
    messages.push(...own);

    for (const e of p.members) {
      const joined = new Date(Math.max(channel.createdAt.getTime(), at(dayKey(e.startDate), "10:00").getTime()));
      const seen = own.filter((m) => m.createdAt >= joined);
      const rp = rng(`comms-cp-${p.key}-${e.id}`);
      const behind = rp.chance(0.25) ? rp.int(1, 6) : 0;
      const last = seen[seen.length - 1 - behind] ?? (behind ? undefined : seen[seen.length - 1]);
      participants.push({
        id: demoId("cp", org.slug, p.key, e.id), channelId: channel.id, userId: e.userId, joinedAt: joined,
        lastReadMessageId: last?.id ?? null, lastReadAt: last?.createdAt ?? null,
      });
    }

    for (let n = 0; n < p.calls; n++) {
      const rc = rng(`comms-call-${org.id}-${p.key}-${n}`);
      const day = rc.pick(days);
      const present = p.members.filter((e) => joinedBy(e, day));
      if (present.length < 2) continue;
      const id = demoId("call", org.slug, p.key, n);
      const initiator = rc.pick(present);
      const rang = workTime(rc, day, 10 * 60, 17 * 60);
      const missed = rc.chance(0.2);
      const answeredAt = addSeconds(rang, rc.int(5, 25));
      const seconds = rc.int(4, 48) * 60 + rc.int(0, 59);
      const endedAt = missed ? addSeconds(rang, 45) : addSeconds(answeredAt, seconds);
      if (endedAt > now) continue;
      calls.push({
        id, orgId: org.id, callType: rc.chance(0.6) ? "video" : "audio", status: missed ? "MISSED" : "COMPLETED", initiatorId: initiator.userId,
        channelId: channel.id, startedAt: missed ? null : answeredAt, endedAt, durationSeconds: missed ? 0 : seconds, createdAt: rang,
      });
      const joiners = missed ? [initiator] : unique([initiator, ...rc.some(present, rc.int(1, Math.min(4, present.length)))]);
      for (const j of joiners) {
        const joinedAt = j === initiator ? rang : addSeconds(answeredAt, rc.int(0, 90));
        callPeople.push({ id: demoId("callp", id, j.id), callId: id, userId: j.userId, joinedAt, leftAt: j === initiator ? endedAt : addMinutes(endedAt, -rc.int(0, 3)) });
      }
    }
  }

  tally.add("messages", await insertAll(messages.map(({ id, channelId, senderId, content, isEdited, createdAt }) => ({ id, channelId, senderId, content, isEdited, createdAt })), (data) => ctx.db.message.createMany({ data, skipDuplicates: true })));
  const savedIds = new Set((await ctx.db.message.findMany({ where: { id: { in: participants.flatMap((p) => (p.lastReadMessageId ? [p.lastReadMessageId] : [])) } }, select: { id: true } })).map((m) => m.id));
  const safeParticipants = participants.map((p) => (p.lastReadMessageId && !savedIds.has(p.lastReadMessageId) ? { ...p, lastReadMessageId: null, lastReadAt: null } : p));
  tally.add("channel participants", await insertAll(safeParticipants, (data) => ctx.db.channelParticipant.createMany({ data, skipDuplicates: true })));
  tally.add("channel calls", await insertAll(calls, (data) => ctx.db.videoCall.createMany({ data, skipDuplicates: true })));
  tally.add("call participants", await insertAll(callPeople, (data) => ctx.db.callParticipant.createMany({ data, skipDuplicates: true })));
}
