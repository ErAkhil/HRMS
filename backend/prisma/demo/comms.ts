import { Prisma } from "@prisma/client";
import type { FillModule } from "./fill";
import { HISTORY_START, demoId, rng, workdays, type Ctx, type Emp, type Org } from "./context";
import { fillActivity } from "./comms-activity";
import { fillAudit, fillEmails } from "./comms-audit";
import { fillChannels } from "./comms-channels";
import { AI_CHATS } from "./comms-copy";
import { fillAnnouncements, fillTickets } from "./comms-desk";
import { fillDirect } from "./comms-dms";
import { loadHistory } from "./comms-history";
import { fillMeetings } from "./comms-meetings";
import { Tally, addMinutes, hasPlan, insertAll, isOriginal, workTime } from "./comms-util";

const FOR_LEADS = new Set(["Team attendance summary", "Drafting a job description", "Onboarding checklist"]);

/** A few people's saved AI assistant chats; the assistant is a PRO MAX feature. */
async function fillAi(ctx: Ctx, org: Org, tally: Tally) {
  if (!hasPlan(org.plan, "PRO_MAX")) return;
  const r = rng(`comms-ai-${org.id}`);
  const days = workdays(org, HISTORY_START, "2026-12-28");
  const picked = [org.admin, ...org.hr.slice(0, 1), ...org.managers.slice(0, 2), ...r.some(org.staff, 3), ...org.employees.filter(isOriginal)];
  const users = [...new Map(picked.map((e) => [e.id, e])).values()];
  const conversations: Prisma.AiConversationCreateManyInput[] = [];
  const messages: Prisma.AiMessageCreateManyInput[] = [];
  const lead = (e: Emp) => e.role !== "EMPLOYEE";
  for (const e of users) {
    const mine = rng(`comms-ai-${e.id}`);
    const chats = mine.some(AI_CHATS.filter((c) => lead(e) || !FOR_LEADS.has(c.title)), mine.int(2, 3));
    chats.forEach((chat, n) => {
      const id = demoId("aic", org.slug, e.id, n);
      let t = workTime(mine, mine.pick(days), 10 * 60, 18 * 60);
      const started = t;
      chat.turns.forEach(([question, answer], k) => {
        if (k) t = addMinutes(t, mine.int(1, 6));
        messages.push({ id: demoId("aim", id, k, "q"), conversationId: id, role: "user", content: question, createdAt: t });
        messages.push({ id: demoId("aim", id, k, "a"), conversationId: id, role: "assistant", content: answer, createdAt: new Date(t.getTime() + 4000) });
      });
      conversations.push({ id, userId: e.userId, orgId: org.id, title: chat.title, createdAt: started, updatedAt: new Date(t.getTime() + 4000) });
    });
  }
  tally.add("AI conversations", await insertAll(conversations, (data) => ctx.db.aiConversation.createMany({ data, skipDuplicates: true })));
  tally.add("AI messages", await insertAll(messages, (data) => ctx.db.aiMessage.createMany({ data, skipDuplicates: true })));
}

/** Demo accounts nobody has signed in to yet get a recent sign-in, so the security page lists them like everyone else. */
async function fillSignIns(ctx: Ctx, org: Org, tally: Tally) {
  const count = await ctx.db.$executeRaw(Prisma.sql`
    UPDATE users SET "lastLoginAt" = now() - (abs(hashtext(id)) % 4320) * interval '1 minute'
    WHERE "orgId" = ${org.id} AND id LIKE 'demo\\_%' AND "lastLoginAt" IS NULL AND "isActive" = true`);
  tally.add("sign-in times set", count);
}

export const comms: FillModule = {
  name: "comms",
  run: async (ctx) => {
    const tally = new Tally();
    for (const org of ctx.orgs) {
      if (!org.employees.length) continue;
      if (hasPlan(org.plan, "PRO_MAX")) {
        await fillChannels(ctx, org, tally);
        await fillDirect(ctx, org, tally);
        await fillMeetings(ctx, org, tally);
        await fillAi(ctx, org, tally);
      }
      await fillAnnouncements(ctx, org, tally);
      await fillTickets(ctx, org, tally);
      const history = await loadHistory(ctx, org);
      await fillAudit(ctx, org, history, tally);
      await fillEmails(ctx, org, history, tally);
      await fillActivity(ctx, org, history, tally);
      await fillSignIns(ctx, org, tally);
    }
    return `${ctx.orgs.length} companies: ${tally.toString()}`;
  },
};
