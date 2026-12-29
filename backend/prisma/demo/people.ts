import type { PrismaClient } from "@prisma/client";
import { nextEmployeeCode } from "../../src/employees/employee-code";
import { addDays, at, demoId, rng, toDate, type Ctx } from "./context";
import type { FillModule } from "./fill";
import { growPlan, newCompanyPlan, type PeoplePlan, type Person } from "./people-build";
import { BALANCE_YEARS, DEPARTMENTS, GROW, LEAVE_ENTITLEMENTS, NEW_COMPANIES, type NewCompany } from "./people-data";

const APPRAISAL_DAY = "2026-04-01";
const DEMO = "demo_";

function revisions(p: Person) {
  if (p.startDate >= "2025-04-01") return [{ annualSalary: p.salary, effectiveFrom: toDate(p.startDate) }];
  const before = Math.round(p.salary / 1.1 / 10_000) * 10_000;
  return [{ annualSalary: before, effectiveFrom: toDate(p.startDate) }, { annualSalary: p.salary, effectiveFrom: toDate(APPRAISAL_DAY) }];
}

function lastLogin(p: Person, today: string) {
  const r = rng(`login-${p.id}`);
  const left = p.endDate !== null && p.endDate < today;
  if (left) return at(p.endDate as string, "17:40");
  if (p.startDate >= addDays(today, -10)) return null;
  return at(addDays(today, -r.int(0, 6)), `${String(r.int(8, 10)).padStart(2, "0")}:${String(r.int(0, 59)).padStart(2, "0")}`);
}

/** Creates the company the way CompanyProvisioner does, minus the #general channel, which comms adds. */
async function ensureCompany(ctx: Ctx, c: NewCompany) {
  const found = await ctx.db.organization.findUnique({ where: { slug: c.slug }, select: { id: true } });
  if (found) return { id: found.id, created: false };
  const org = await ctx.db.organization.create({
    data: {
      id: demoId("org", c.slug), name: c.name, slug: c.slug, plan: c.plan, timezone: "Asia/Kolkata", workDays: [1, 2, 3, 4, 5],
      address: c.address, taxId: c.taxId, hrEmail: `hr@${c.domain}`,
    },
  });
  if (c.trialDays) {
    await ctx.db.subscription.createMany({
      data: [{ id: demoId("sub", c.slug), orgId: org.id, plan: c.plan, status: "trialing", currentPeriodEnd: at(addDays(ctx.today, c.trialDays), "23:59") }],
      skipDuplicates: true,
    });
  }
  const source = ctx.orgs.find((o) => o.slug === "monja") ?? ctx.orgs[0];
  const holidays = await ctx.db.holiday.findMany({ where: { orgId: source.id }, select: { date: true, name: true, optional: true } });
  await ctx.db.holiday.createMany({
    data: holidays.map((h) => ({ id: demoId("hol", c.slug, h.date.toISOString().slice(0, 10)), orgId: org.id, ...h })),
    skipDuplicates: true,
  });
  return { id: org.id, created: true };
}

async function ensureDepartments(db: PrismaClient, orgId: string, slug: string, names: string[]) {
  await db.department.createMany({
    data: names.map((name) => ({
      id: demoId("dept", slug, name), orgId, name,
      description: DEPARTMENTS[name]?.description ?? null,
      color: DEPARTMENTS[name]?.color ?? "#6366F1",
    })),
    skipDuplicates: true,
  });
  const rows = await db.department.findMany({ where: { orgId }, select: { id: true, name: true } });
  return new Map(rows.map((d) => [d.name, d.id]));
}

async function addPeople(ctx: Ctx, orgId: string, plan: PeoplePlan, depts: Map<string, string>) {
  const ids = plan.people.map((p) => p.id);
  const have = new Set((await ctx.db.employee.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((e) => e.id));
  let added = 0;
  let clashes = 0;
  for (const p of plan.people) {
    if (have.has(p.id)) continue;
    if (p.managerId && p.managerId.startsWith(DEMO) && !have.has(p.managerId)) continue;
    if (await ctx.db.user.findUnique({ where: { email: p.email }, select: { id: true } })) {
      clashes += 1;
      continue;
    }
    const left = p.endDate !== null && p.endDate < ctx.today;
    const joined = at(p.startDate, "10:00");
    await ctx.db.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          id: p.userId, email: p.email, passwordHash: ctx.passwordHash, role: p.role, orgId, isActive: !left,
          lastLoginAt: lastLogin(p, ctx.today), tokenVersion: left ? 1 : 0, createdAt: joined,
        },
      });
      await tx.employee.create({
        data: {
          id: p.id, userId: p.userId, orgId, employeeCode: await nextEmployeeCode(tx, orgId),
          firstName: p.firstName, lastName: p.lastName, email: p.email, phone: p.phone, title: p.title,
          departmentId: depts.get(p.dept) ?? null, managerId: p.managerId, employmentType: p.employmentType,
          startDate: toDate(p.startDate), endDate: p.endDate ? toDate(p.endDate) : null, exitReason: p.exitReason,
          salary: p.salary, isActive: !left, createdAt: joined,
          salaryRevisions: { create: revisions(p).map((r) => ({ ...r, orgId })) },
        },
      });
    });
    have.add(p.id);
    added += 1;
  }
  return { added, clashes };
}

async function setHeads(db: PrismaClient, slug: string, plan: PeoplePlan, depts: Map<string, string>) {
  const present = new Set((await db.employee.findMany({ where: { id: { in: Object.values(plan.heads) } }, select: { id: true } })).map((e) => e.id));
  for (const [name, headId] of Object.entries(plan.heads)) {
    const id = depts.get(name);
    if (id === demoId("dept", slug, name) && present.has(headId)) await db.department.update({ where: { id }, data: { headId } });
  }
}

/** ANNUAL/SICK/CASUAL for 2026 and 2027; people who have left only keep 2026. */
async function addBalances(db: PrismaClient) {
  const people = await db.employee.findMany({ select: { id: true, isActive: true } });
  const data = people.flatMap((e) =>
    BALANCE_YEARS.filter((y) => e.isActive || y === 2026).flatMap((year) => LEAVE_ENTITLEMENTS.map((l) => ({ employeeId: e.id, leaveType: l.leaveType, year, total: l.total }))),
  );
  const { count } = await db.leaveBalance.createMany({ data, skipDuplicates: true });
  return count;
}

export const people: FillModule = {
  name: "people",
  run: async (ctx) => {
    const notes: string[] = [];
    let total = 0;
    let clashes = 0;
    for (const g of GROW) {
      const org = ctx.orgs.find((o) => o.slug === g.slug);
      if (!org) continue;
      const original = org.everyone.filter((e) => !e.id.startsWith(DEMO));
      const manager = (dept: string) => original.find((e) => e.role === "MANAGER" && e.departmentName === dept)?.id ?? org.admin.id;
      const plan = growPlan(g, {
        slug: g.slug, domain: org.domain, adminId: org.admin.id, engManagerId: manager("Engineering"), salesManagerId: manager("Sales"),
        taken: new Set(original.map((e) => e.email.toLowerCase())),
      });
      const depts = await ensureDepartments(ctx.db, org.id, g.slug, plan.departments);
      const res = await addPeople(ctx, org.id, plan, depts);
      await setHeads(ctx.db, g.slug, plan, depts);
      total += res.added;
      clashes += res.clashes;
    }
    for (const c of NEW_COMPANIES) {
      const org = await ensureCompany(ctx, c);
      if (org.created) notes.push(`created ${c.name}`);
      const plan = newCompanyPlan(c);
      const depts = await ensureDepartments(ctx.db, org.id, c.slug, plan.departments);
      const res = await addPeople(ctx, org.id, plan, depts);
      await setHeads(ctx.db, c.slug, plan, depts);
      total += res.added;
      clashes += res.clashes;
    }
    const balances = await addBalances(ctx.db);
    if (clashes) notes.push(`${clashes} skipped (email taken)`);
    return [`${total} people added`, `${balances} leave balances`, ...notes].join(", ");
  },
};
