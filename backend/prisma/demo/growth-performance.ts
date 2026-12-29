import type { GoalStatus, Prisma, PrismaClient } from "@prisma/client";
import { mergeComments } from "../../src/performance/reviews.logic";
import { addDays, at, demoId, HISTORY_START, rng, toDate, type Emp, type Org } from "./context";
import { dayBetween, endDates, GOALS, later, maxDay, minDay, notFuture, officeTime, REVIEW_FEEDBACK, SELF_NOTES, startKey, type Rng } from "./growth-text";

type ReviewRow = Prisma.PerformanceReviewCreateManyInput;

const PAST = { period: "Q3 2026", type: "Quarterly", created: "2026-10-05", joinedBy: "2026-08-31" } as const;
const NOW = { period: "Q4 2026", type: "Quarterly", created: "2026-12-15", joinedBy: "2026-12-01" } as const;
const SELF = { period: "Q4 2026", type: "Annual Review" } as const;

function scored(r: Rng) {
  const roll = r.next();
  const band = roll < 0.15 ? "high" : roll < 0.8 ? "good" : "low";
  const score = band === "high" ? r.int(88, 97) : band === "good" ? r.int(72, 87) : r.int(55, 71);
  return { score, feedback: r.pick(REVIEW_FEEDBACK[band]) };
}

/** As ReviewsService.reviewerWithoutManager: another HR admin, else a super admin, else the person on paper. */
function reviewerOf(org: Org, e: Emp): string {
  if (e.managerId && org.everyone.some((m) => m.id === e.managerId)) return e.managerId;
  const office = [...org.hr, ...org.employees.filter((x) => x.role === "SUPER_ADMIN")].filter((x) => x.id !== e.id);
  return office[0]?.id ?? e.id;
}

/** The active manager who scores an open review now (reviews.logic currentReviewerId), for completed ones. */
function scorerOf(org: Org, e: Emp): string {
  const manager = org.employees.find((m) => m.id === e.managerId);
  return manager?.id ?? reviewerOf(org, e);
}

function reviews(org: Org, left: Map<string, string>, today: string): ReviewRow[] {
  const rows: ReviewRow[] = [];
  const pastCreated = at(PAST.created, "10:00");
  for (const e of org.everyone) {
    const end = left.get(e.id);
    if (startKey(e) > PAST.joinedBy || (end && end < "2026-10-20")) continue;
    const r = rng(`review:${PAST.period}:${e.id}`);
    const { score, feedback } = scored(r);
    const completedAt = officeTime(r, dayBetween(r, "2026-10-08", "2026-10-30") ?? "2026-10-20");
    rows.push({
      id: demoId("review", org.slug, PAST.period, e.id), revieweeId: e.id, reviewerId: reviewerOf(org, e), period: PAST.period, type: PAST.type,
      score, comments: feedback, status: "COMPLETED", completedAt, createdAt: pastCreated, updatedAt: completedAt,
    });
  }
  const nowCreated = at(NOW.created, "10:30");
  for (const e of org.employees) {
    if (startKey(e) > NOW.joinedBy) continue;
    const r = rng(`review:${NOW.period}:${e.id}`);
    const scorer = scorerOf(org, e);
    const base = { id: demoId("review", org.slug, NOW.period, e.id), revieweeId: e.id, period: NOW.period, type: NOW.type, createdAt: nowCreated };
    if (scorer !== e.id && r.chance(0.4)) {
      const { score, feedback } = scored(r);
      const completedAt = later(officeTime(r, dayBetween(r, "2026-12-16", today) ?? today), nowCreated);
      rows.push({ ...base, reviewerId: scorer, score, comments: feedback, status: "COMPLETED", completedAt, updatedAt: completedAt });
    } else {
      rows.push({ ...base, reviewerId: reviewerOf(org, e), status: "PENDING", updatedAt: nowCreated });
    }
  }
  const selfR = rng(`review:self:${org.id}`);
  for (const [i, e] of selfR.some(org.staff, 4).entries()) {
    const created = officeTime(selfR, dayBetween(selfR, maxDay("2026-12-01", startKey(e)), today) ?? today);
    const notes = SELF_NOTES[i % SELF_NOTES.length];
    const base = { id: demoId("review", org.slug, "self", SELF.period, e.id), revieweeId: e.id, period: SELF.period, type: SELF.type, createdAt: created };
    const scorer = scorerOf(org, e);
    if (i === 0 && scorer !== e.id) {
      const { score, feedback } = scored(selfR);
      const completedAt = notFuture(new Date(created.getTime() + 2 * 86_400_000));
      rows.push({ ...base, reviewerId: scorer, score, comments: mergeComments(notes, feedback), status: "COMPLETED", completedAt: later(completedAt, created), updatedAt: later(completedAt, created) });
    } else {
      rows.push({ ...base, reviewerId: reviewerOf(org, e), comments: notes, status: "PENDING", updatedAt: created });
    }
  }
  return rows;
}

const PROGRESS = [0, 0, 10, 20, 35, 40, 50, 60, 65, 75, 80, 90, 100, 100, 100] as const;

/** Status as PerformanceService.updateGoalProgress sets it. */
const goalStatus = (progress: number): GoalStatus => (progress >= 100 ? "COMPLETED" : progress > 0 ? "IN_PROGRESS" : "NOT_STARTED");

function goals(org: Org, today: string): Prisma.GoalCreateManyInput[] {
  const rows: Prisma.GoalCreateManyInput[] = [];
  for (const e of org.employees) {
    const r = rng(`goals:${e.id}`);
    const own = GOALS[(e.departmentName ?? "") as keyof typeof GOALS] ?? [];
    const all = [...own, ...(e.role === "MANAGER" || e.role === "SUPER_ADMIN" ? GOALS.Management : []), ...GOALS.common];
    const pool = [...new Map(all.map((g) => [g[0], g] as const)).values()];
    const from = maxDay(HISTORY_START, startKey(e));
    for (const [i, [title, description]] of r.some(pool, r.int(2, 4)).entries()) {
      const createdDay = dayBetween(r, from, minDay(today, maxDay(from, "2026-11-20"))) ?? today;
      const progress = r.pick(PROGRESS);
      const createdAt = officeTime(r, createdDay);
      const updatedAt = progress > 0 ? later(officeTime(r, dayBetween(r, createdDay, today) ?? today), createdAt) : createdAt;
      const due = progress >= 100 ? r.pick(["2026-11-30", "2026-12-31"]) : r.pick(["2026-12-31", "2027-01-31", "2027-03-31"]);
      rows.push({
        id: demoId("goal", org.slug, e.id, i), employeeId: e.id, title, description, progress, status: goalStatus(progress),
        dueDate: toDate(due < createdDay ? addDays(createdDay, 30) : due), createdAt, updatedAt,
      });
    }
  }
  return rows;
}

/** Performance is a PRO feature: a finished Q3 cycle, an open Q4 cycle, a few self-scheduled reviews, and goals. */
export async function fillPerformance(db: PrismaClient, org: Org, today: string) {
  const left = await endDates(db, org);
  const planned = reviews(org, left, today);
  // The app refuses a second review for the same person, period and type, so one made by hand wins.
  const existing = await db.performanceReview.findMany({
    where: { revieweeId: { in: org.everyone.map((e) => e.id) }, period: { in: [PAST.period, NOW.period] } },
    select: { id: true, revieweeId: true, period: true, type: true },
  });
  const taken = new Set(existing.map((x) => `${x.revieweeId}|${x.period}|${x.type}`));
  const ours = new Set(existing.map((x) => x.id));
  const fresh = planned.filter((p) => ours.has(p.id ?? "") || !taken.has(`${p.revieweeId}|${p.period}|${p.type}`));
  const [made, goalsMade] = await db.$transaction([
    db.performanceReview.createMany({ data: fresh, skipDuplicates: true }),
    db.goal.createMany({ data: goals(org, today), skipDuplicates: true }),
  ]);
  return { reviews: made.count, goals: goalsMade.count };
}
