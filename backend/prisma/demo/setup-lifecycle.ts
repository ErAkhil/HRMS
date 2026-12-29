import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { UserPreferences } from "../../src/auth/preferences.logic";
import { resolvePreferences } from "../../src/auth/preferences.logic";
import { hashToken, INVITE_TTL_MS } from "../../src/invitations/invitation.logic";
import { EXIT_TASKS } from "../../src/onboarding/exit-checklist.logic";
import { computeOnboardingSummary, type OnboardingTaskItem } from "../../src/onboarding/onboarding.logic";
import { addDays, at, demoId, rng, toDate, type Ctx } from "./context";
import { hasPlan, isDemo, type SetupOrg } from "./setup-shared";

/** The checklist OnboardingService starts every record with. */
const ONBOARDING_TASKS = ["IT Setup & Equipment", "Badge & Access Cards", "HR Documentation", "Team Introduction", "Complete Onboarding Courses"];

const ticked = (titles: readonly { id: number; title: string }[], done: number): OnboardingTaskItem[] =>
  titles.map((t, i) => ({ id: t.id, title: t.title, done: i < done }));
const json = (tasks: OnboardingTaskItem[]) => tasks as unknown as Prisma.InputJsonValue;

export async function addOnboarding(ctx: Ctx, s: SetupOrg) {
  if (!hasPlan(s.org, "PRO_MAX")) return 0;
  const joiners = s.active.filter((p) => p.startKey >= addDays(ctx.today, -75)).sort((a, b) => a.startKey.localeCompare(b.startKey));
  const base = ONBOARDING_TASKS.map((title, i) => ({ id: i + 1, title }));
  const data = joiners.map((p, i) => {
    const fromEnd = joiners.length - 1 - i;
    const done = i === 0 ? 5 : fromEnd === 0 ? 0 : fromEnd === 1 ? 2 : 3;
    const tasks = ticked(base, done);
    return {
      id: demoId("onb", p.id), employeeId: p.id, status: computeOnboardingSummary(tasks).status, tasks: json(tasks),
      startDate: toDate(p.startKey), dueDate: toDate(addDays(p.startKey, 30)), createdAt: at(addDays(p.startKey, -3), "10:00"),
    };
  });
  const { count } = await ctx.db.onboardingRecord.createMany({ data, skipDuplicates: true });
  return count;
}

export async function addExitChecklists(ctx: Ctx, s: SetupOrg) {
  if (!hasPlan(s.org, "PRO_MAX")) return 0;
  const exits = s.people.filter((p) => p.exitReason && p.endDate && p.endDate >= addDays(ctx.today, -90));
  const assetsHeld = new Set((await ctx.db.asset.findMany({ where: { orgId: s.org.id, status: "ASSIGNED", assignedToId: { in: exits.map((e) => e.id) } }, select: { assignedToId: true } })).map((a) => a.assignedToId));
  const data = exits.map((p) => {
    const upcoming = (p.endDate as string) >= ctx.today;
    const tasks = EXIT_TASKS.map((t) => ({ ...t, done: upcoming ? t.id === 2 : !(t.id === 1 && assetsHeld.has(p.id)) }));
    return { id: demoId("exit", p.id), employeeId: p.id, tasks: json(tasks) };
  });
  const { count } = await ctx.db.exitChecklist.createMany({ data, skipDuplicates: true });
  return count;
}

export async function addInvitations(ctx: Ctx, s: SetupOrg) {
  const users = await ctx.db.user.findMany({
    where: { orgId: s.org.id, id: { in: s.active.filter((p) => isDemo(p.id)).map((p) => p.userId) } },
    select: { id: true, lastLoginAt: true, createdAt: true },
  });
  const r = rng(`invites-${s.org.slug}`);
  const never = users.filter((u) => !u.lastLoginAt);
  const joinedRecently = users.filter((u) => u.lastLoginAt && u.createdAt >= at(addDays(ctx.today, -75), "00:00"));
  const now = at(ctx.today, "10:00");
  const rows = [
    ...never.map((u, i) => {
      const sent = i === 0 && r.chance(0.35) ? new Date(now.getTime() - INVITE_TTL_MS - 2 * 86_400_000) : new Date(now.getTime() - r.int(1, 4) * 86_400_000);
      return { userId: u.id, sent, acceptedAt: null, sentCount: i === 0 ? 2 : 1 };
    }),
    ...joinedRecently.map((u) => ({ userId: u.id, sent: u.createdAt, acceptedAt: new Date(u.createdAt.getTime() + r.int(2, 30) * 3_600_000), sentCount: 1 })),
  ];
  const { count } = await ctx.db.invitation.createMany({
    data: rows.map((x) => ({
      id: demoId("invite", x.userId), orgId: s.org.id, userId: x.userId, tokenHash: hashToken(`demo-invite-${x.userId}`),
      expiresAt: new Date(x.sent.getTime() + INVITE_TTL_MS), acceptedAt: x.acceptedAt, sentCount: x.sentCount, lastSentAt: x.sent,
      invitedById: s.hrUserId, createdAt: x.sent,
    })),
    skipDuplicates: true,
  });
  return count;
}

const PREFERENCE_VARIANTS: Partial<UserPreferences>[] = [
  {},
  { emailDigest: "weekly" },
  { emailDigest: "none", notifications: { pushEnabled: true, leaveApprovals: true, performanceReviews: true, taskAssignments: true, meetingReminders: false } },
  { notifications: { pushEnabled: true, leaveApprovals: true, performanceReviews: false, taskAssignments: true, meetingReminders: true } },
  { privacy: { showOnlineStatus: false, showInDirectory: true, allowHrAnalytics: true } },
];

export async function addPreferences(ctx: Ctx, s: SetupOrg) {
  const r = rng(`prefs-${s.org.slug}`);
  let n = 0;
  for (const p of s.active.filter((x) => isDemo(x.userId))) {
    const prefs = resolvePreferences(undefined, r.pick(PREFERENCE_VARIANTS));
    const res = await ctx.db.user.updateMany({ where: { id: p.userId, preferences: { equals: Prisma.DbNull } }, data: { preferences: prefs } });
    n += res.count;
  }
  return n;
}

const PROSPECTS = [
  { email: "rohini.bhave@tulsiorganics.in", companyName: "Tulsi Organics", firstName: "Rohini", lastName: "Bhave" },
  { email: "farhan.mirza@quillcraft.io", companyName: "Quillcraft Media", firstName: "Farhan", lastName: "Mirza" },
  { email: "naresh.kumar@greenmilefreight.in", companyName: "Greenmile Freight", firstName: "Naresh", lastName: "Kumar" },
];

/** Sign-ups waiting for their emailed code; the sign-up clean-up job removes them once they expire. */
export async function addSignupRequests(ctx: Ctx) {
  const now = Date.now();
  const { count } = await ctx.db.signupRequest.createMany({
    data: PROSPECTS.map((p, i) => ({
      id: demoId("signup", i + 1), email: p.email, codeHash: createHash("sha256").update(`demo-code-${p.email}`).digest("hex"),
      payload: { companyName: p.companyName, firstName: p.firstName, lastName: p.lastName, timezone: "Asia/Kolkata", passwordHash: ctx.passwordHash },
      attempts: i === 2 ? 2 : 0, sends: i === 1 ? 2 : 1, expiresAt: new Date(now + (10 + i * 5) * 60_000), ip: `103.21.${58 + i}.${14 + i * 7}`,
    })),
    skipDuplicates: true,
  });
  return count;
}
