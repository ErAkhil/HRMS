import type { ShiftType } from "@prisma/client";
import { scheduleProblem } from "../../src/attendance/shift-day.logic";
import { shiftKey, withoutConflicts, type PlannedShift } from "../../src/attendance/shift-week.logic";
import { chainProblem, type ChainStepInput } from "../../src/leave/approval-routing.logic";
import { addDays, at, demoId, isWeekend, rng, toDate, dayKey, type Ctx } from "./context";
import { DEPT_SCHEDULE, FALLBACK_OFFICE, OFFICES, ORG_DETAILS, SCHEDULES, SUBSCRIPTION_END, WORKFLOWS } from "./setup-config-data";
import { hasPlan, isDemo, type SetupOrg } from "./setup-shared";

export async function addOffices(ctx: Ctx, s: SetupOrg) {
  const offices = OFFICES[s.org.slug] ?? [FALLBACK_OFFICE];
  const { count } = await ctx.db.officeLocation.createMany({
    data: offices.map((o, i) => ({
      id: demoId("office", s.org.slug, i), orgId: s.org.id, name: o.name, address: o.address,
      latitude: o.lat, longitude: o.lng, radiusMeters: o.radius, isActive: o.active ?? true, createdAt: at("2026-09-15", `10:0${i}`),
    })),
    skipDuplicates: true,
  });
  return count;
}

export async function addSchedules(ctx: Ctx, s: SetupOrg) {
  const { db } = ctx;
  const depts = new Set(s.org.departments.map((d) => d.name));
  const wanted = SCHEDULES.filter((w) =>
    w.key === "general" || (w.key === "early" && (depts.has("Operations") || depts.has("Logistics"))) ||
    (w.key === "late" && depts.has("Customer Support")) || (w.key === "night" && depts.has("Customer Support") && hasPlan(s.org, "PRO_MAX")));
  const hasDefault = (await db.workSchedule.count({ where: { orgId: s.org.id, isDefault: true } })) > 0;
  const { count } = await db.workSchedule.createMany({
    data: wanted.filter((w) => !scheduleProblem(w)).map(({ key, ...w }) => ({ ...w, id: demoId("ws", s.org.slug, key), orgId: s.org.id, isDefault: key === "general" && !hasDefault })),
    skipDuplicates: true,
  });
  const rows = await db.workSchedule.findMany({ where: { orgId: s.org.id, name: { in: wanted.map((w) => w.name) } }, select: { id: true, name: true } });
  const byKey = new Map(wanted.map((w) => [w.key, rows.find((r) => r.name === w.name)?.id]));
  const support = s.active.filter((p) => isDemo(p.id) && p.departmentName === "Customer Support" && p.role === "EMPLOYEE");
  for (const p of s.active.filter((x) => isDemo(x.id) && x.departmentName && DEPT_SCHEDULE[x.departmentName])) {
    const key = p.id === support[support.length - 1]?.id && byKey.get("night") ? "night" : DEPT_SCHEDULE[p.departmentName as string];
    const scheduleId = byKey.get(key);
    if (scheduleId) await db.employee.updateMany({ where: { id: p.id, workScheduleId: null }, data: { workScheduleId: scheduleId } });
  }
  return count;
}

const ROTATION: ShiftType[] = ["MORNING", "EVENING", "NIGHT"];
const SHIFT_NOTES = ["Covering for a colleague on leave", "Client go-live support", "Month-end processing", "Peak season cover"];

export async function addShifts(ctx: Ctx, s: SetupOrg) {
  const r = rng(`shifts-${s.org.slug}`);
  const rostered = ["Customer Support", "Operations", "Logistics"];
  const pool = [...s.active.filter((p) => p.role === "EMPLOYEE" && rostered.includes(p.departmentName ?? "")), ...s.active.filter((p) => p.role === "EMPLOYEE")];
  const people = [...new Map(pool.map((p) => [p.id, p])).values()].slice(0, hasPlan(s.org, "PRO") ? 6 : 3);
  const from = "2026-12-07";
  const to = "2027-01-10";
  const saved = await ctx.db.shiftAssignment.findMany({ where: { orgId: s.org.id, date: { gte: toDate(from), lte: toDate(to) } }, select: { employeeId: true, date: true, shiftType: true } });
  const savedMap = new Map(saved.map((x) => [shiftKey(x.employeeId, dayKey(x.date)), x.shiftType]));
  const planned: PlannedShift[] = [];
  people.forEach((p, i) => {
    for (let d = from, week = 0; d <= to; d = addDays(d, 1)) {
      if (d !== from && new Date(`${d}T00:00:00Z`).getUTCDay() === 1) week += 1;
      if (savedMap.has(shiftKey(p.id, d))) continue;
      const cycle = hasPlan(s.org, "PRO") ? ROTATION : ROTATION.slice(0, 2);
      const shiftType: ShiftType = isWeekend(d) || s.org.holidays.has(d) ? "OFF" : cycle[(week + i) % cycle.length];
      planned.push({ employeeId: p.id, day: d, shiftType, notes: shiftType !== "OFF" && r.chance(0.06) ? r.pick(SHIFT_NOTES) : null });
    }
  });
  const managerUser = (managerId: string | null) => s.people.find((p) => p.id === managerId)?.userId ?? s.hrUserId;
  const { count } = await ctx.db.shiftAssignment.createMany({
    data: withoutConflicts(planned, savedMap).map((p) => ({
      id: demoId("shift", p.employeeId, p.day), orgId: s.org.id, employeeId: p.employeeId, date: toDate(p.day), shiftType: p.shiftType,
      notes: p.notes, assignedBy: managerUser(people.find((x) => x.id === p.employeeId)?.managerId ?? null),
    })),
    skipDuplicates: true,
  });
  return count;
}

export async function addApprovalChains(ctx: Ctx, s: SetupOrg) {
  if (!hasPlan(s.org, "PRO")) return 0;
  const { db } = ctx;
  const hasDefault = (await db.approvalChain.count({ where: { orgId: s.org.id, isDefault: true } })) > 0;
  const chains: { key: string; name: string; isDefault: boolean; steps: ChainStepInput[] }[] = [
    { key: "standard", name: "Manager then HR", isDefault: !hasDefault, steps: [{ kind: "MANAGER" }, { kind: "ROLE", role: "HR_ADMIN", autoApprove: true }] },
    { key: "finance", name: "Finance: manager, director, HR", isDefault: false, steps: [{ kind: "MANAGER" }, { kind: "USER", userId: s.org.admin.userId }, { kind: "ROLE", role: "HR_ADMIN", autoApprove: true }] },
    { key: "leads", name: "People managers: HR only", isDefault: false, steps: [{ kind: "ROLE", role: "HR_ADMIN" }] },
  ];
  let added = 0;
  for (const c of chains.filter((x) => !chainProblem(x.steps))) {
    const id = demoId("chain", s.org.slug, c.key);
    const res = await db.approvalChain.createMany({ data: [{ id, orgId: s.org.id, name: c.name, isDefault: c.isDefault, createdAt: at("2026-09-20", "11:00") }], skipDuplicates: true });
    if (!(await db.approvalChain.findUnique({ where: { id }, select: { id: true } }))) continue;
    added += res.count;
    await db.approvalChainStep.createMany({
      data: c.steps.map((st, i) => ({ id: demoId("chainstep", s.org.slug, c.key, i + 1), chainId: id, position: i + 1, kind: st.kind, role: st.role ?? null, userId: st.userId ?? null, autoApprove: st.autoApprove ?? false })),
      skipDuplicates: true,
    });
    const members = c.key === "finance"
      ? s.active.filter((p) => isDemo(p.id) && p.departmentName === "Finance" && p.role === "EMPLOYEE")
      : c.key === "leads" ? s.active.filter((p) => isDemo(p.id) && p.role === "MANAGER") : [];
    if (members.length) await db.employee.updateMany({ where: { id: { in: members.map((m) => m.id) }, approvalChainId: null }, data: { approvalChainId: id } });
  }
  return added;
}

export async function addWorkflows(ctx: Ctx, s: SetupOrg) {
  const r = rng(`workflows-${s.org.slug}`);
  const list = hasPlan(s.org, "PRO") ? WORKFLOWS : WORKFLOWS.slice(0, 2);
  const { count } = await ctx.db.workflow.createMany({
    data: list.map((w, i) => {
      const runs = i === list.length - 1 ? 0 : r.int(3, 60);
      return {
        id: demoId("wf", s.org.slug, w.key), orgId: s.org.id, name: w.name, description: w.description, trigger: w.trigger,
        isEnabled: i % 4 !== 3, runsCount: runs, lastRunAt: runs ? at(addDays(ctx.today, -r.int(0, 12)), "09:15") : null,
        createdAt: at(addDays("2026-09-01", i * 9), "12:00"),
      };
    }),
    skipDuplicates: true,
  });
  return count;
}

export async function addSubscriptionAndSettings(ctx: Ctx, s: SetupOrg) {
  const { db } = ctx;
  const { count } = await db.subscription.createMany({
    data: [{ id: demoId("sub", s.org.slug), orgId: s.org.id, plan: s.org.plan, status: "active", currentPeriodEnd: at(SUBSCRIPTION_END[s.org.plan], "23:59") }],
    skipDuplicates: true,
  });
  const details = ORG_DETAILS[s.org.slug];
  const hrEmail = s.people.find((p) => p.userId === s.hrUserId)?.email ?? s.org.admin.email;
  if (details) {
    await db.organization.updateMany({ where: { id: s.org.id, address: null }, data: { address: details.address } });
    await db.organization.updateMany({ where: { id: s.org.id, taxId: null }, data: { taxId: details.taxId } });
  }
  await db.organization.updateMany({ where: { id: s.org.id, hrEmail: null }, data: { hrEmail } });
  return count;
}
