import type { UserRole } from "@prisma/client";
import { addDays, demoId, isWeekend, rng, toDate, dayKey } from "./context";
import { DEPARTMENTS, EXIT_REASONS, FIRST_NAMES, LAST_NAMES, type GrowSpec, type NewCompany, type TitleBand } from "./people-data";

export type Person = {
  key: string; id: string; userId: string;
  firstName: string; lastName: string; email: string; phone: string;
  title: string; role: UserRole; dept: string; managerId: string | null;
  salary: number; startDate: string; endDate: string | null; exitReason: string | null;
  employmentType: string;
};

export type PeoplePlan = { people: Person[]; departments: string[]; heads: Record<string, string> };

type Rng = ReturnType<typeof rng>;
type Draft = Omit<Person, "id" | "userId" | "firstName" | "lastName" | "email" | "phone" | "salary" | "title" | "employmentType"> & {
  band: TitleBand; named?: { firstName: string; lastName: string; title: string; salary: number };
};

export const empId = (slug: string, key: string) => demoId("emp", slug, key);
export const userId = (slug: string, key: string) => demoId("user", slug, key);

/** A working day picked between two days, inclusive. */
function dayBetween(r: Rng, from: string, to: string) {
  const span = Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
  let d = addDays(from, r.int(0, Math.max(0, span)));
  while (isWeekend(d)) d = addDays(d, 1);
  return d;
}

const salaryOf = (r: Rng, [, min, max]: TitleBand) => Math.round((min + r.next() * (max - min)) * 10) * 10_000;
const handle = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** Names, emails and pay for the drafts, avoiding emails already taken in the company. */
function finish(slug: string, domain: string, drafts: Draft[], taken: Set<string>): Person[] {
  const r = rng(`names-${slug}`);
  const usedNames = new Set<string>();
  return drafts.map((d) => {
    let firstName = d.named?.firstName ?? "";
    let lastName = d.named?.lastName ?? "";
    while (!d.named && (!firstName || usedNames.has(`${firstName} ${lastName}`))) [firstName, lastName] = [r.pick(FIRST_NAMES), r.pick(LAST_NAMES)];
    usedNames.add(`${firstName} ${lastName}`);
    const base = `${handle(firstName)}.${handle(lastName)}`;
    let email = `${base}@${domain}`;
    for (let n = 2; taken.has(email); n++) email = `${base}${n}@${domain}`;
    taken.add(email);
    const phone = `+91 ${r.pick(["98", "97", "99", "88", "70", "81", "63"])}${String(r.int(10_000_000, 99_999_999))}`;
    const salary = d.named?.salary ?? salaryOf(r, d.band);
    const employmentType = d.role === "EMPLOYEE" && r.chance(0.08) ? "Contract" : "Full-time";
    return {
      key: d.key, id: empId(slug, d.key), userId: userId(slug, d.key), firstName, lastName, email, phone,
      title: d.named?.title ?? d.band[0], role: d.role, dept: d.dept, managerId: d.managerId, salary,
      startDate: d.startDate, endDate: d.endDate, exitReason: d.exitReason, employmentType,
    };
  });
}

const JOINER_WINDOWS: [string, string][] = [["2026-10-26", "2026-11-10"], ["2026-11-16", "2026-12-04"], ["2026-12-21", "2026-12-24"]];

function staffDraft(r: Rng, key: string, dept: string, managerId: string | null, joiner?: [string, string]): Draft {
  const spec = DEPARTMENTS[dept];
  return {
    key, dept, managerId, role: "EMPLOYEE", band: r.pick(spec.titles),
    startDate: joiner ? dayBetween(r, joiner[0], joiner[1]) : dayBetween(r, "2022-01-03", "2026-09-28"),
    endDate: null, exitReason: null,
  };
}

function leaverDrafts(r: Rng, count: number, depts: [string, string | null][]): Draft[] {
  return Array.from({ length: count }, (_, i) => {
    const [dept, managerId] = depts[i % depts.length];
    return {
      ...staffDraft(r, `x${i + 1}`, dept, managerId),
      startDate: dayBetween(r, "2022-03-01", "2025-06-30"),
      endDate: dayBetween(r, i === 0 ? "2026-10-05" : "2026-11-10", i === 0 ? "2026-10-30" : "2026-12-18"),
      exitReason: r.pick(EXIT_REASONS),
    };
  });
}

export type ExistingRefs = { slug: string; domain: string; adminId: string; engManagerId: string | null; salesManagerId: string | null; taken: Set<string> };

/** About sixteen new people for one of the five original companies. */
export function growPlan(g: GrowSpec, refs: ExistingRefs): PeoplePlan {
  const r = rng(`grow-${g.slug}`);
  const [d0, d1, d2] = g.newDepartments;
  const id = (key: string) => empId(g.slug, key);
  const drafts: Draft[] = [
    { key: "m3", dept: d0, managerId: refs.adminId, role: "MANAGER", band: DEPARTMENTS[d0].head, startDate: dayBetween(r, "2021-02-01", "2023-06-30"), endDate: null, exitReason: null },
    { key: "m4", dept: d1, managerId: refs.adminId, role: "MANAGER", band: DEPARTMENTS[d1].head, startDate: dayBetween(r, "2021-02-01", "2023-06-30"), endDate: null, exitReason: null },
    { key: "l1", dept: d2, managerId: refs.adminId, role: "EMPLOYEE", band: DEPARTMENTS[d2].lead, startDate: dayBetween(r, "2021-06-01", "2024-03-31"), endDate: null, exitReason: null },
  ];
  if (g.extraHr) drafts.push({ key: "hr2", dept: "Human Resources", managerId: refs.adminId, role: "HR_ADMIN", band: DEPARTMENTS["Human Resources"].lead, startDate: dayBetween(r, "2022-01-03", "2025-08-29"), endDate: null, exitReason: null });
  const slots: [string, string | null][] = [
    [d0, id("m3")], [d0, id("m3")], [d0, id("m3")], [d1, id("m4")], [d1, id("m4")], [d1, id("m4")], [d2, id("l1")], [d2, id("l1")],
    ["Engineering", refs.engManagerId], ["Engineering", refs.engManagerId], ["Engineering", refs.engManagerId], ["Sales", refs.salesManagerId], ["Sales", refs.salesManagerId],
  ];
  const joiners: Record<number, [string, string]> = { 2: JOINER_WINDOWS[0], 5: JOINER_WINDOWS[1], 10: JOINER_WINDOWS[2] };
  slots.forEach(([dept, mgr], i) => drafts.push(staffDraft(r, `s${String(i + 1).padStart(2, "0")}`, dept, mgr, joiners[i])));
  if (g.upcomingExit) {
    const leaving = drafts.find((d) => d.key === "s09");
    if (leaving) Object.assign(leaving, { endDate: dayBetween(r, "2027-01-15", "2027-01-29"), exitReason: r.pick(["Resignation", "Relocation"]) });
  }
  drafts.push(...leaverDrafts(r, g.leavers, [["Engineering", refs.engManagerId], ["Sales", refs.salesManagerId]]));
  return { people: finish(g.slug, refs.domain, drafts, refs.taken), departments: [d0, d1, d2], heads: { [d0]: id("m3"), [d1]: id("m4"), [d2]: id("l1") } };
}

/** Everyone in a new company, admin first, managers before their reports. */
export function newCompanyPlan(c: NewCompany): PeoplePlan {
  const r = rng(`new-${c.slug}`);
  const id = (key: string) => empId(c.slug, key);
  const adminId = id("admin");
  const drafts: Draft[] = [{
    key: "admin", dept: "General", managerId: null, role: "HR_ADMIN", band: [c.admin.title, c.admin.salaryLakh, c.admin.salaryLakh],
    named: { firstName: c.admin.firstName, lastName: c.admin.lastName, title: c.admin.title, salary: c.admin.salaryLakh * 100_000 },
    startDate: c.admin.startDate, endDate: null, exitReason: null,
  }];
  const departments = ["General"];
  const heads: Record<string, string> = { General: adminId };
  if (c.hr) {
    departments.push("Human Resources");
    heads["Human Resources"] = id("hr");
    drafts.push({ key: "hr", dept: "Human Resources", managerId: adminId, role: "HR_ADMIN", band: DEPARTMENTS["Human Resources"].head, startDate: dayBetween(r, c.admin.startDate, "2023-12-29"), endDate: null, exitReason: null });
  }
  let n = 0;
  c.teams.forEach((t, ti) => {
    departments.push(t.dept);
    const spec = DEPARTMENTS[t.dept];
    const headKey = t.hasManager ? `m${ti + 1}` : `s${String(n + 1).padStart(2, "0")}`;
    heads[t.dept] = id(headKey);
    if (t.hasManager) drafts.push({ key: headKey, dept: t.dept, managerId: adminId, role: "MANAGER", band: spec.head, startDate: dayBetween(r, c.admin.startDate, "2024-06-28"), endDate: null, exitReason: null });
    for (let i = 0; i < t.staff; i++) {
      n += 1;
      const key = `s${String(n).padStart(2, "0")}`;
      const isLead = !t.hasManager && i === 0;
      const joiner = ti < 2 && i === t.staff - 1 && (c.plan !== "BASIC" || ti === 0) ? JOINER_WINDOWS[ti === 0 ? 2 : 1] : undefined;
      const draft = staffDraft(r, key, t.dept, isLead ? adminId : id(headKey), joiner);
      if (draft.startDate < c.admin.startDate) draft.startDate = dayBetween(r, c.admin.startDate, "2026-09-28");
      drafts.push(isLead ? { ...draft, band: spec.lead } : draft);
    }
  });
  const first = c.teams[0];
  const leaverDept: [string, string | null] = [first.dept, first.hasManager ? id("m1") : adminId];
  drafts.push(...leaverDrafts(r, c.leavers, [leaverDept]).map((d) => (d.startDate < c.admin.startDate ? { ...d, startDate: c.admin.startDate } : d)));
  return { people: finish(c.slug, c.domain, drafts, new Set()), departments, heads };
}

export const isRecentJoiner = (startDate: Date, today: string) => dayKey(startDate) >= addDays(today, -75);
