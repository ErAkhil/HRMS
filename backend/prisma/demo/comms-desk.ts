import type { Prisma, TicketPriority, TicketStatus } from "@prisma/client";
import { resolvedAtAfter } from "../../src/helpdesk/helpdesk.logic";
import { HISTORY_START, at, demoId, rng, workdays, type Ctx, type Org } from "./context";
import { ANNOUNCEMENTS, TICKETS } from "./comms-copy";
import { addMinutes, hasPlan, hrDesk, insertAll, joinedBy, workTime, type Tally } from "./comms-util";

/** Company and department announcements, with confirmations from most but not all of their audience. */
export async function fillAnnouncements(ctx: Ctx, org: Org, tally: Tally) {
  const r = rng(`comms-announcements-${org.id}`);
  const now = new Date();
  const teams = org.departments.filter((d) => org.employees.some((e) => e.departmentId === d.id));
  const rows: Prisma.AnnouncementCreateManyInput[] = [];
  const acks: Prisma.AnnouncementAckCreateManyInput[] = [];
  for (const a of ANNOUNCEMENTS) {
    const publishedAt = at(a.day, "10:30");
    if (publishedAt > now) continue;
    const department = a.department === undefined ? null : teams[a.department] ?? null;
    if (a.department !== undefined && !department) continue;
    const expiresAt = a.expires ? at(a.expires, "00:00") : null;
    const id = demoId("ann", org.slug, a.key);
    rows.push({
      id, orgId: org.id, title: a.title, body: a.body, authorId: (a.byAdmin ? org.admin : hrDesk(org)[0]).userId, pinned: a.pinned ?? false,
      requiresAck: a.requiresAck ?? false, departmentId: department?.id ?? null, publishedAt, expiresAt, createdAt: publishedAt,
    });
    if (!a.requiresAck) continue;
    const audience = org.employees.filter((e) => joinedBy(e, a.day) && (!department || e.departmentId === department.id));
    for (const e of audience) {
      if (!r.chance(a.ackRate ?? 0.8)) continue;
      const ackAt = addMinutes(publishedAt, r.int(15, 5 * 24 * 60));
      if (ackAt > now || (expiresAt && ackAt >= expiresAt)) continue;
      acks.push({ id: demoId("ack", id, e.id), announcementId: id, employeeId: e.id, ackAt });
    }
  }
  tally.add("announcements", await insertAll(rows, (data) => ctx.db.announcement.createMany({ data, skipDuplicates: true })));
  tally.add("announcement acks", await insertAll(acks, (data) => ctx.db.announcementAck.createMany({ data, skipDuplicates: true })));
}

const PRIORITIES: TicketPriority[] = ["LOW", "MEDIUM", "MEDIUM", "MEDIUM", "HIGH", "HIGH", "URGENT"];

function statusFor(position: number): TicketStatus {
  if (position < 0.3) return "CLOSED";
  if (position < 0.55) return "RESOLVED";
  if (position < 0.7) return "IN_PROGRESS";
  if (position < 0.8) return "WAITING";
  return "OPEN";
}

/** Helpdesk tickets in every category and state, answered by HR, with a few internal notes (PRO and up). */
export async function fillTickets(ctx: Ctx, org: Org, tally: Tally) {
  if (!hasPlan(org.plan, "PRO")) return;
  const r = rng(`comms-tickets-${org.id}`);
  const now = new Date();
  const desk = hrDesk(org);
  const raisers = [...org.staff, ...org.managers];
  if (!raisers.length) return;
  const days = workdays(org, HISTORY_START, "2026-12-28");
  const count = Math.min(Math.max(8, Math.round(org.employees.length * 0.9)), TICKETS.length * 2);
  const offset = r.int(0, TICKETS.length - 1);

  const drafts = Array.from({ length: count }, (_, i) => {
    const raiser = r.pick(raisers);
    const pool = days.filter((d) => joinedBy(raiser, d));
    return { i, copy: TICKETS[(i + offset) % TICKETS.length], raiser, createdAt: workTime(r, r.pick(pool.length ? pool : days), 9 * 60 + 30, 18 * 60) };
  }).filter((d) => d.createdAt < now).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const base = (await ctx.db.ticket.aggregate({ where: { orgId: org.id, NOT: { id: { startsWith: "demo_" } } }, _max: { number: true } }))._max.number ?? 0;
  const tickets: Prisma.TicketCreateManyInput[] = [];
  const comments: Prisma.TicketCommentCreateManyInput[] = [];

  drafts.forEach((d, n) => {
    const status = statusFor(n / drafts.length);
    const id = demoId("ticket", org.slug, d.i);
    const helpers = desk.filter((h) => h.id !== d.raiser.id);
    const assignee = status === "OPEN" && r.chance(0.5) ? null : r.pick(helpers.length ? helpers : desk);
    const shown = { OPEN: assignee ? 1 : 0, IN_PROGRESS: 1, WAITING: 2, RESOLVED: d.copy.replies.length, CLOSED: d.copy.replies.length }[status];
    let t = d.createdAt;
    d.copy.replies.slice(0, shown).forEach((body, k) => {
      const next = addMinutes(t, r.int(30, 26 * 60));
      if (next > now) return;
      t = next;
      const author = k % 2 === 0 ? assignee ?? desk[0] : d.raiser;
      comments.push({ id: demoId("tcomment", id, k), ticketId: id, authorId: author.id, body, internal: false, createdAt: t });
    });
    if (d.copy.note && status !== "OPEN") {
      const noteAt = addMinutes(d.createdAt, r.int(20, 120));
      if (noteAt < now) comments.push({ id: demoId("tcomment", id, "note"), ticketId: id, authorId: (assignee ?? desk[0]).id, body: d.copy.note, internal: true, createdAt: noteAt });
    }
    const doneAt = addMinutes(t, r.int(5, 60));
    const finished = status === "RESOLVED" || status === "CLOSED";
    const resolvedAt = finished ? resolvedAtAfter("RESOLVED", null, doneAt > now ? t : doneAt) : null;
    tickets.push({
      id, orgId: org.id, number: base + n + 1, raisedById: d.raiser.id, assigneeId: assignee?.id ?? null, category: d.copy.category,
      priority: r.pick(PRIORITIES), status, subject: d.copy.subject, description: d.copy.description, resolvedAt,
      createdAt: d.createdAt, updatedAt: resolvedAt ?? t,
    });
  });

  tally.add("tickets", await insertAll(tickets, (data) => ctx.db.ticket.createMany({ data, skipDuplicates: true })));
  const saved = new Set((await ctx.db.ticket.findMany({ where: { id: { in: tickets.map((t) => t.id as string) } }, select: { id: true } })).map((t) => t.id));
  tally.add("ticket comments", await insertAll(comments.filter((c) => saved.has(c.ticketId)), (data) => ctx.db.ticketComment.createMany({ data, skipDuplicates: true })));
}
