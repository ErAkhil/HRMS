import type { KudosBadge, Prisma, PrismaClient, SurveyKind } from "@prisma/client";
import { MESSAGE_MAX } from "../../src/recognition/kudos.logic";
import { isValidScore } from "../../src/recognition/pulse.logic";
import { at, demoId, rng, toDate, type Emp, type Org } from "./context";
import { dayBetween, endDates, maxDay, minDay, officeTime, startKey, type Rng } from "./growth-text";

type SurveySeed = {
  key: string; title: string; question: string; kind: SurveyKind; opens: string; closes: string; share: number;
  scores: readonly number[]; comments: readonly string[];
};

const SURVEYS: SurveySeed[] = [
  {
    key: "enps-oct", title: "October eNPS", question: "How likely are you to recommend working here to a friend?", kind: "ENPS",
    opens: "2026-10-12", closes: "2026-10-26", share: 0.75, scores: [6, 7, 8, 8, 9, 9, 9, 10, 10, 5, 7, 8],
    comments: ["Great team and supportive manager.", "Would like clearer growth paths.", "Flexible hours make a big difference.", "Salary revisions could be more frequent."],
  },
  {
    key: "workload-nov", title: "Workload check", question: "How manageable was your workload this month?", kind: "RATING",
    opens: "2026-11-16", closes: "2026-11-30", share: 0.65, scores: [2, 3, 3, 4, 4, 4, 4, 5, 5, 3],
    comments: ["Release week was intense.", "Balanced overall.", "Too many meetings on Mondays.", "Good support from the team when things got busy."],
  },
  {
    key: "tools-dec", title: "Tools and equipment", question: "How happy are you with the tools and equipment you work with?", kind: "RATING",
    opens: "2026-12-21", closes: "2027-01-08", share: 0.45, scores: [3, 4, 4, 4, 5, 5, 2, 4],
    comments: ["A second monitor would help.", "Laptop is getting slow.", "VPN drops sometimes.", "Very happy with the new headsets."],
  },
  {
    key: "party-dec", title: "Year-end celebration", question: "How would you rate this year's year-end celebration plans?", kind: "RATING",
    opens: "2026-12-26", closes: "2027-01-10", share: 0.08, scores: [4, 5, 5], comments: ["Looking forward to it!"],
  },
];

/**
 * Who took part and what they said are written as separate rows with nothing linking them, as PulseService.respond
 * does: answers keep only the day, and their ids follow day order with same-day answers shuffled, so neither the id
 * nor the order points back at a participation.
 */
function survey(org: Org, seed: SurveySeed, left: Map<string, string>, today: string, createdBy: string) {
  const r = rng(`pulse:${org.id}:${seed.key}`);
  const opensAt = at(seed.opens, "09:00");
  const closesAt = at(seed.closes, "18:00");
  const surveyId = demoId("pulse", org.slug, seed.key);
  const lastDay = minDay(seed.closes, today);
  const eligible = org.everyone.filter((e) => startKey(e) <= seed.opens && (left.get(e.id) ?? "9999") >= lastDay);
  const takers = r.some(eligible, Math.max(seed.key === "party-dec" ? 2 : 3, Math.round(eligible.length * seed.share)));
  const participations: Prisma.PulseParticipationCreateManyInput[] = [];
  const days: string[] = [];
  for (const e of takers) {
    const day = dayBetween(r, seed.opens, lastDay) ?? seed.opens;
    days.push(day);
    participations.push({ id: demoId("pulsep", surveyId, e.id), surveyId, employeeId: e.id, createdAt: officeTime(r, day) });
  }
  const shuffle = rng(`pulse-answers:${surveyId}`);
  const answers = days.map((day) => ({ day, tie: shuffle.next() })).sort((a, b) => a.day.localeCompare(b.day) || a.tie - b.tie);
  const responses: Prisma.PulseResponseCreateManyInput[] = answers.map((a, i) => {
    const score = shuffle.pick(seed.scores);
    return {
      id: demoId("pulser", surveyId, String(i).padStart(3, "0")), surveyId, day: toDate(a.day),
      score: isValidScore(seed.kind, score) ? score : seed.kind === "ENPS" ? 8 : 4,
      comment: shuffle.chance(0.35) ? shuffle.pick(seed.comments) : null,
    };
  });
  const row: Prisma.PulseSurveyCreateManyInput = {
    id: surveyId, orgId: org.id, title: seed.title, question: seed.question, kind: seed.kind, createdBy, opensAt, closesAt, createdAt: opensAt,
  };
  return { row, participations, responses };
}

const KUDOS: Record<KudosBadge, readonly string[]> = {
  TEAM_PLAYER: ["Thanks for jumping in to help with the release, you made it so much smoother!", "Always the first to offer help. The team is lucky to have you."],
  PROBLEM_SOLVER: ["You cracked that production issue in record time. Brilliant debugging!", "Thanks for untangling the report numbers, saved us hours."],
  EXTRA_MILE: ["Stayed late to get the client demo ready. Really appreciate it.", "Went far beyond the brief on the onboarding docs. Thank you!"],
  CUSTOMER_HERO: ["The client called out your support by name. Fantastic work!", "Turned an angry customer into a happy one. Amazing patience."],
  LEADERSHIP: ["Great job leading the sprint planning while the lead was away.", "Your calm guidance during the outage kept everyone focused."],
  INNOVATION: ["Loved the automation script you built for the weekly reports.", "Your idea for the new dashboard layout made it so much clearer."],
};
const BADGES = Object.keys(KUDOS) as KudosBadge[];

function kudos(org: Org, left: Map<string, string>, today: string): Prisma.KudosCreateManyInput[] {
  const r = rng(`kudos:${org.id}`);
  const people = org.everyone;
  if (people.length < 2) return [];
  const rows: Prisma.KudosCreateManyInput[] = [];
  const total = Math.round(people.length * 2.5);
  for (let i = 0; i < total; i++) {
    const from = r.pick(people);
    const to = pickColleague(r, people, from);
    // More in December, so this month's leaderboard is busy.
    const window = r.chance(0.45) ? "2026-12-01" : "2026-10-01";
    const lastDay = minDay(today, minDay(left.get(from.id) ?? today, left.get(to.id) ?? today));
    const day = dayBetween(r, maxDay(window, maxDay(startKey(from), startKey(to))), lastDay);
    if (!day) continue;
    const badge = r.pick(BADGES);
    rows.push({
      id: demoId("kudos", org.slug, i), orgId: org.id, fromId: from.id, toId: to.id, badge,
      message: r.pick(KUDOS[badge]).slice(0, MESSAGE_MAX), createdAt: officeTime(r, day, 10, 19),
    });
  }
  return rows;
}

function pickColleague(r: Rng, people: readonly Emp[], from: Emp): Emp {
  const team = people.filter((p) => p.id !== from.id && (p.managerId === from.managerId || p.managerId === from.id || p.id === from.managerId));
  return r.chance(0.7) && team.length ? r.pick(team) : r.pick(people.filter((p) => p.id !== from.id));
}

/** Engagement is PRO (recognition and surveys controllers): two closed surveys, two open, and kudos. */
export async function fillEngagement(db: PrismaClient, org: Org, today: string) {
  const left = await endDates(db, org);
  const createdBy = (org.hr[0] ?? org.admin).userId;
  const built = SURVEYS.filter((s) => s.opens <= today).map((s) => survey(org, s, left, today, createdBy));
  const [s, p, a, k] = await db.$transaction([
    db.pulseSurvey.createMany({ data: built.map((b) => b.row), skipDuplicates: true }),
    db.pulseParticipation.createMany({ data: built.flatMap((b) => b.participations), skipDuplicates: true }),
    db.pulseResponse.createMany({ data: built.flatMap((b) => b.responses), skipDuplicates: true }),
    db.kudos.createMany({ data: kudos(org, left, today), skipDuplicates: true }),
  ]);
  return { surveys: s.count, participations: p.count, responses: a.count, kudos: k.count };
}
