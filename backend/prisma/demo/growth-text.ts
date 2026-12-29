import type { Plan, PrismaClient } from "@prisma/client";
import { addDays, at, dayKey, toDate, type Emp, type Org, type rng } from "./context";

export type Rng = ReturnType<typeof rng>;

// Same order as PLAN_RANK in src/plan/plan.service.ts, which can't be imported here without loading Nest and Redis.
const RANK: Record<Plan, number> = { BASIC: 0, PRO: 1, PRO_PLUS: 2, PRO_MAX: 3 };
export const planAtLeast = (plan: Plan, min: Plan) => RANK[plan] >= RANK[min];

export const startKey = (e: Emp) => dayKey(e.startDate);
export const maxDay = (a: string, b: string) => (a > b ? a : b);
export const minDay = (a: string, b: string) => (a < b ? a : b);
export const daysBetween = (from: string, to: string) => Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);

/** A day from..to inclusive; null when the range is empty. */
export function dayBetween(r: Rng, from: string, to: string): string | null {
  const span = daysBetween(from, to);
  return span < 0 ? null : addDays(from, r.int(0, span));
}

/** An instant during office hours in India on that day, never later than a few minutes ago. */
export function officeTime(r: Rng, day: string, from = 9, to = 18): Date {
  const when = at(day, `${String(r.int(from, to)).padStart(2, "0")}:${String(r.int(0, 59)).padStart(2, "0")}`);
  return notFuture(when);
}

export function notFuture(d: Date): Date {
  const latest = Date.now() - 5 * 60_000;
  return d.getTime() > latest ? new Date(latest - (d.getTime() % 3_600_000)) : d;
}

export const later = (a: Date, b: Date) => (a > b ? a : b);

/** Who left and when, which the context leaves out. */
export async function endDates(db: PrismaClient, org: Org): Promise<Map<string, string>> {
  const rows = await db.employee.findMany({ where: { orgId: org.id, endDate: { not: null } }, select: { id: true, endDate: true } });
  return new Map(rows.flatMap((e) => (e.endDate ? [[e.id, dayKey(e.endDate)] as const] : [])));
}

/** The person's active manager, else HR or the admin; never the person themselves. */
export function approverFor(org: Org, e: Emp, r: Rng): Emp | null {
  const manager = org.employees.find((m) => m.id === e.managerId && m.id !== e.id && m.role !== "EMPLOYEE");
  const office = [...org.hr, org.admin].filter((x) => x && x.id !== e.id);
  if (manager && (!office.length || !r.chance(0.2))) return manager;
  return office.length ? r.pick(office) : null;
}

export const FIRST_NAMES = [
  "Aarav", "Vivaan", "Aditya", "Arjun", "Sai", "Reyansh", "Krishna", "Ishaan", "Rohan", "Kabir", "Ananya", "Diya", "Aadhya",
  "Saanvi", "Myra", "Kiara", "Pari", "Riya", "Meera", "Tanvi", "Harpreet", "Gurleen", "Simran", "Manpreet", "Jaskaran",
  "Navdeep", "Rahul", "Pooja", "Sneha", "Karan", "Nikhil", "Shreya", "Varun", "Kavya", "Yash", "Isha", "Aman", "Nisha",
] as const;

export const LAST_NAMES = [
  "Sharma", "Verma", "Gupta", "Singh", "Kaur", "Mehta", "Malhotra", "Chopra", "Bansal", "Agarwal", "Iyer", "Nair", "Reddy",
  "Rao", "Joshi", "Kulkarni", "Patel", "Shah", "Sandhu", "Gill", "Dhillon", "Bhatia", "Khanna", "Saxena", "Mishra", "Das",
] as const;

export const MAIL_HOSTS = ["gmail.com", "outlook.com", "yahoo.in", "hotmail.com", "proton.me"] as const;

export const phone = (r: Rng) => `+91 ${r.pick(["98", "97", "99", "88", "70", "62"])}${String(r.int(10_000_000, 99_999_999))}`;

export const LOCATIONS = ["Chandigarh", "Mohali", "Panchkula", "Remote (India)", "Hybrid - Chandigarh"] as const;

export const REVIEW_FEEDBACK = {
  high: [
    "Consistently delivers ahead of schedule and lifts the whole team. Ready for a larger scope next quarter.",
    "Outstanding ownership this quarter. Took on the hardest problems and mentored two newer colleagues.",
    "Excellent quality of work and very dependable. Stakeholders ask for them by name.",
  ],
  good: [
    "Solid quarter. Met every commitment and communicated clearly. Next step: lead a small initiative end to end.",
    "Reliable and collaborative. Would like to see more proactive suggestions in planning meetings.",
    "Good progress on core goals. Keep building depth in the areas discussed in our one-on-ones.",
  ],
  low: [
    "Some deadlines slipped this quarter. Agreed on a weekly check-in and clearer priorities for next quarter.",
    "Needs to improve estimation and ask for help earlier. Training plan agreed for the coming months.",
  ],
} as const;

export const SELF_NOTES = [
  "This quarter I shipped the items on my plan and picked up support work when the team was short. I'd like to talk about growth paths.",
  "I want feedback on how I handled the client escalation in November, and on taking more ownership of planning.",
  "Highlights: finished my certification, automated the monthly report, onboarded a new joiner. Areas to grow: public speaking.",
  "I'd like to discuss moving towards a lead role and what I should focus on in the next two quarters.",
] as const;

export const GOALS = {
  common: [
    ["Complete a professional certification", "Finish one certification relevant to my role by the end of the quarter."],
    ["Improve documentation", "Write or refresh documentation for the processes I own so anyone can pick them up."],
    ["Present at a team knowledge session", "Prepare and run one internal session on something I learned this quarter."],
    ["Reduce turnaround time on requests", "Bring the average response time on requests assigned to me under one working day."],
    ["Learn a new tool used by the team", "Get comfortable enough with the tool to use it in day-to-day work."],
  ],
  Engineering: [
    ["Raise unit test coverage to 80%", "Add tests for the modules I own and keep coverage above 80%."],
    ["Ship the reporting module", "Deliver the reporting module with exports and filters to production."],
    ["Cut API response time by 30%", "Profile the slowest endpoints and fix the top five."],
    ["Zero high-severity bugs in release", "Catch high-severity issues before release through reviews and testing."],
  ],
  Sales: [
    ["Close 12 new accounts this quarter", "Grow the pipeline and convert at least 12 qualified leads."],
    ["Achieve 110% of quarterly target", "Beat the quarterly revenue target by 10%."],
    ["Run 20 product demos", "Book and deliver 20 demos with qualified prospects."],
  ],
  "Human Resources": [
    ["Cut time-to-hire to 30 days", "Streamline screening and interview scheduling for open roles."],
    ["Roll out the new onboarding checklist", "Make sure every joiner this quarter follows the new checklist."],
    ["Launch quarterly engagement survey", "Run the pulse survey and share results with managers."],
  ],
  Management: [
    ["Hold monthly one-on-ones with every report", "Keep a steady rhythm of one-on-ones and track action items."],
    ["Finalise next year's budget", "Agree the department budget with finance before year end."],
    ["Improve team eNPS by 10 points", "Act on survey feedback and measure again next quarter."],
  ],
} as const;
