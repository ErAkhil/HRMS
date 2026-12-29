import type { Prisma, ProjectStatus, TaskPriority, TaskStatus } from "@prisma/client";
import { addDays, at, demoId, HISTORY_START, rng, toDate, weekday, type Ctx, type Emp } from "./context";
import type { TimeOrg } from "./time-data";
import { PERSONAL_TASKS, PROJECTS, type ProjectTemplate } from "./time-projects-text";
import { inChunks, maxDay, minDay } from "./time-util";

type Rand = ReturnType<typeof rng>;
type TaskRow = Prisma.TaskCreateManyInput;

const weighted = <T>(r: Rand, table: readonly [T, number][]): T => {
  let x = r.next() * table.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of table) if ((x -= w) < 0) return v;
  return table[table.length - 1][0];
};
const PRIORITY: readonly [TaskPriority, number][] = [["HIGH", 25], ["MEDIUM", 50], ["LOW", 25]];
const ACTIVE_MIX: readonly [TaskStatus, number][] = [["DONE", 33], ["IN_REVIEW", 12], ["IN_PROGRESS", 28], ["TODO", 27]];
const HOLD_MIX: readonly [TaskStatus, number][] = [["DONE", 30], ["IN_PROGRESS", 20], ["TODO", 50]];
const CANCEL_MIX: readonly [TaskStatus, number][] = [["DONE", 35], ["IN_PROGRESS", 25], ["TODO", 40]];

/** A due date that gives every board some overdue work, some due this week and the rest ahead. */
function dueFor(r: Rand, status: TaskStatus, start: string, today: string, until: string | null) {
  if (status === "DONE") {
    const finished = addDays(start, r.int(7, 120));
    return finished < today ? finished : addDays(today, -r.int(1, 10));
  }
  const x = r.next();
  if (x < 0.18) return addDays(today, -r.int(1, 12));
  if (x < 0.4) return addDays(today, r.int(0, Math.max(0, 5 - weekday(today))));
  const ahead = addDays(today, r.int(5, 50));
  return until && until > today ? minDay(ahead, until) : ahead;
}

function task(r: Rand, t: TimeOrg, now: Date, today: string, o: { id: string; projectId: string | null; title: string; status: TaskStatus; start: string; until: string | null; assignee: Emp | null; creator: Emp }): TaskRow {
  const due = dueFor(r, o.status, o.start, today, o.until);
  const createdDay = minDay(maxDay(o.start, addDays(due, -r.int(10, 40))), addDays(today, -1));
  const createdAt = at(createdDay, "11:00") > now ? new Date(now.getTime() - 3_600_000) : at(createdDay, "11:00");
  const doneAt = at(minDay(due, addDays(today, -1)), "17:30");
  const updatedAt = o.status === "DONE" ? (doneAt < createdAt ? createdAt : doneAt) : new Date(Math.max(createdAt.getTime(), now.getTime() - r.int(1, 120) * 3_600_000));
  return {
    id: o.id, orgId: t.org.id, projectId: o.projectId, title: o.title, description: null, status: o.status, priority: weighted(r, PRIORITY),
    dueDate: toDate(due), assigneeId: o.assignee?.id ?? null, createdById: o.creator.id, createdAt, updatedAt,
  };
}

/** Projects and tasks (PRO and up); returns which projects are billable, for timesheets. */
export async function fillProjects(ctx: Ctx, t: TimeOrg, orgIndex: number, now: Date) {
  const billable = new Map<string, boolean>();
  if (!t.advanced) return { projects: 0, tasks: 0, billable };
  const org = t.org;
  const today = ctx.today;
  const r = rng(`projects:${org.id}`);
  const others = PROJECTS.filter((p) => p.key !== "internal");
  const picked: ProjectTemplate[] = Array.from({ length: org.employees.length >= 15 ? 6 : 5 }, (_, k) => others[(orgIndex * 2 + k) % others.length]);
  const statuses: ProjectStatus[] = ["ACTIVE", "ACTIVE", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"];
  const internal = PROJECTS.find((p) => p.key === "internal");
  const teams = org.departments.map((d) => org.employees.filter((e) => e.departmentId === d.id)).filter((m) => m.length);
  const leads = [...org.managers, ...org.hr, org.admin].filter(Boolean);

  const projects: Prisma.ProjectCreateManyInput[] = [];
  const tasks: TaskRow[] = [];
  const plan: { tpl: ProjectTemplate; status: ProjectStatus; team: Emp[] }[] = picked.map((tpl, k) => {
    let team = teams.length ? teams[k % teams.length] : org.employees;
    if (team.length < 3) team = [...team, ...r.some(org.staff.filter((s) => !team.includes(s)), 3)];
    return { tpl, status: statuses[k], team };
  });
  if (internal) plan.push({ tpl: internal, status: "ACTIVE", team: [...org.hr, ...org.managers, org.admin].filter(Boolean) });

  for (const { tpl, status, team } of plan) {
    const id = demoId("project", org.id, tpl.key);
    billable.set(id, tpl.billable);
    const start = tpl.key === "internal" ? "2026-04-01" : status === "COMPLETED" ? "2026-07-15" : addDays(HISTORY_START, -r.int(5, 60));
    const due = tpl.key === "internal" ? null : status === "COMPLETED" ? addDays(today, -r.int(10, 30)) : status === "CANCELLED" ? "2026-12-20" : addDays(today, r.int(25, 80));
    const creator = team.find((e) => e.role !== "EMPLOYEE") ?? leads[0] ?? team[0];
    const mix = status === "ACTIVE" ? ACTIVE_MIX : status === "ON_HOLD" ? HOLD_MIX : CANCEL_MIX;
    const own = tpl.tasks.map((title, j) => {
      const s: TaskStatus = status === "COMPLETED" ? "DONE" : weighted(r, mix);
      const assignee = s === "TODO" && r.chance(0.08) ? null : r.pick(team);
      return task(r, t, now, today, { id: demoId("task", org.id, tpl.key, j), projectId: id, title, status: s, start, until: due, assignee, creator });
    });
    tasks.push(...own);
    const done = own.filter((x) => x.status === "DONE").length;
    projects.push({
      id, orgId: org.id, name: tpl.name, description: tpl.description, status, startDate: toDate(start), dueDate: due ? toDate(due) : null,
      progress: Math.round((done / own.length) * 100), createdAt: at(start, "10:00"),
    });
  }

  const counts = new Map<string, number>();
  for (const x of tasks) if (x.assigneeId) counts.set(x.assigneeId, (counts.get(x.assigneeId) ?? 0) + 1);
  const stored = await ctx.db.task.groupBy({ by: ["assigneeId"], where: { orgId: org.id, NOT: { id: { startsWith: "demo_" } } }, _count: { _all: true } });
  for (const s of stored) if (s.assigneeId) counts.set(s.assigneeId, (counts.get(s.assigneeId) ?? 0) + s._count._all);
  for (const e of org.employees) {
    const pr = rng(`ptask:${e.id}`);
    const need = Math.max(0, 2 - (counts.get(e.id) ?? 0)) + (pr.chance(0.4) ? 1 : 0);
    const manager = org.employees.find((m) => m.id === e.managerId);
    const creator = manager ?? org.hr.find((h) => h.id !== e.id) ?? e;
    pr.some(PERSONAL_TASKS, need).forEach((title, k) => {
      const s = weighted(pr, ACTIVE_MIX);
      tasks.push(task(pr, t, now, today, { id: demoId("ptask", e.id, k), projectId: null, title, status: s, start: HISTORY_START, until: null, assignee: e, creator }));
    });
  }

  const p = await inChunks(projects, (c) => ctx.db.project.createMany({ data: c, skipDuplicates: true }));
  const n = await inChunks(tasks, (c) => ctx.db.task.createMany({ data: c, skipDuplicates: true }));
  return { projects: p, tasks: n, billable };
}
