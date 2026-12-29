import type { Plan, PrismaClient, UserRole } from "@prisma/client";

/** Everything a fill module needs, reloaded after each module so later ones see the people earlier ones added. */
export type Emp = {
  id: string; userId: string; orgId: string; email: string; firstName: string; lastName: string; name: string;
  role: UserRole; title: string; managerId: string | null; departmentId: string | null; departmentName: string | null;
  salary: number; startDate: Date; isActive: boolean;
};

export type Org = {
  id: string; name: string; slug: string; domain: string; plan: Plan; timezone: string;
  /** Active people only, admin first. */
  employees: Emp[];
  /** Includes people who have left, for history. */
  everyone: Emp[];
  admin: Emp; hr: Emp[]; managers: Emp[]; staff: Emp[];
  departments: { id: string; name: string }[];
  /** Holiday days as YYYY-MM-DD. */
  holidays: Set<string>;
};

export type Ctx = {
  db: PrismaClient;
  /** Today in India, YYYY-MM-DD. Every demo company works in Asia/Kolkata. */
  today: string;
  orgs: Org[];
  /** The bcrypt hash every demo account shares (password123). */
  passwordHash: string;
};

/** History starts here, so every page has about three months behind it. */
export const HISTORY_START = "2026-10-01";

const IST_OFFSET_MIN = 330;

export const demoId = (...parts: (string | number)[]) => "demo_" + parts.map((p) => String(p).replace(/[^A-Za-z0-9-]/g, "")).join("_");

/**
 * Accounts people sign in with to try the demo: the original people (ids without "demo_") and the admin and HR
 * account of each company this fill created. Top-ups make sure their pages are never empty.
 */
export const isSignInAccount = (employeeId: string) => !employeeId.startsWith("demo_") || /^demo_emp_[a-z0-9-]+_(admin|hr)$/.test(employeeId);

/** A repeatable random source, so a second run makes the same choices and skips what exists. */
export function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)],
    chance: (p: number) => next() < p,
    some: <T>(list: readonly T[], n: number): T[] => [...list].sort(() => next() - 0.5).slice(0, Math.min(n, list.length)),
  };
}

export const dayKey = (d: Date) => d.toISOString().slice(0, 10);
/** A @db.Date value for a YYYY-MM-DD day. */
export const toDate = (key: string) => new Date(`${key}T00:00:00.000Z`);
export const addDays = (key: string, n: number) => dayKey(new Date(toDate(key).getTime() + n * 86_400_000));
/** The instant of a wall-clock time in India on that day, e.g. at("2026-11-03", "09:30"). */
export const at = (key: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(toDate(key).getTime() + (h * 60 + m - IST_OFFSET_MIN) * 60_000);
};
export const weekday = (key: string) => toDate(key).getUTCDay();
export const isWeekend = (key: string) => [0, 6].includes(weekday(key));

/** Working days from..to inclusive, without weekends and the company's holidays. */
export function workdays(org: Org, from: string, to: string) {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (!isWeekend(d) && !org.holidays.has(d)) days.push(d);
  return days;
}

export const todayInIndia = () => dayKey(new Date(Date.now() + IST_OFFSET_MIN * 60_000));

export async function loadContext(db: PrismaClient): Promise<Ctx> {
  const sample = await db.user.findFirst({ where: { email: "akhil@monja.com" }, select: { passwordHash: true } });
  if (!sample) throw new Error("The five demo companies are missing: run prisma/seed-companies.ts first");
  const orgs = await db.organization.findMany({
    orderBy: { createdAt: "asc" },
    include: {
      departments: { select: { id: true, name: true }, orderBy: { name: "asc" } },
      holidays: { select: { date: true } },
      employees: { include: { user: { select: { role: true, isActive: true } }, department: { select: { name: true } } }, orderBy: { employeeCode: "asc" } },
    },
  });
  const rank: Record<UserRole, number> = { SUPER_ADMIN: 0, HR_ADMIN: 1, MANAGER: 2, EMPLOYEE: 3 };
  return {
    db,
    today: todayInIndia(),
    passwordHash: sample.passwordHash,
    orgs: orgs.map((o) => {
      const everyone: Emp[] = o.employees.map((e) => ({
        id: e.id, userId: e.userId, orgId: o.id, email: e.email, firstName: e.firstName, lastName: e.lastName,
        name: [e.firstName, e.lastName].filter(Boolean).join(" "), role: e.user.role, title: e.title,
        managerId: e.managerId, departmentId: e.departmentId, departmentName: e.department?.name ?? null,
        salary: Number(e.salary), startDate: e.startDate, isActive: e.isActive && e.user.isActive,
      }));
      const employees = everyone.filter((e) => e.isActive).sort((a, b) => rank[a.role] - rank[b.role]);
      const domain = employees[0]?.email.split("@")[1] ?? `${o.slug}.com`;
      return {
        id: o.id, name: o.name, slug: o.slug, domain, plan: o.plan, timezone: o.timezone,
        employees, everyone, admin: employees[0],
        hr: employees.filter((e) => e.role === "HR_ADMIN"),
        managers: employees.filter((e) => e.role === "MANAGER"),
        staff: employees.filter((e) => e.role === "EMPLOYEE"),
        departments: o.departments,
        holidays: new Set(o.holidays.map((h) => dayKey(h.date))),
      };
    }),
  };
}
