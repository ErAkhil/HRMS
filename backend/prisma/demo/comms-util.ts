import type { Plan } from "@prisma/client";
import { PLAN_RANK } from "../../src/plan/plan.service";
import { HISTORY_START, at, dayKey, rng, workdays, type Emp, type Org } from "./context";

/**
 * Random picks are made from this fixed calendar, never from "up to today", so a run on another day or another
 * database makes the same choices; rows that fall after the moment of the run are skipped until a later run.
 */
export const STORY_END = "2027-01-29";
export const storyDays = (org: Org) => workdays(org, HISTORY_START, STORY_END);

/** A yes/no that depends only on the key, so it never shifts when other rows are added or removed. */
export const chanceOf = (key: string, p: number) => rng(key).next() < p;

/** The person is one of the original sign-in accounts rather than a filled-in demo person. */
export const isOriginal = (e: Emp) => !e.id.startsWith("demo_") && !e.userId.startsWith("demo_");

export const hasPlan = (plan: Plan, min: Plan) => PLAN_RANK[plan] >= PLAN_RANK[min];

export type Rng = {
  next: () => number;
  int: (min: number, max: number) => number;
  pick: <T>(list: readonly T[]) => T;
  chance: (p: number) => boolean;
  some: <T>(list: readonly T[], n: number) => T[];
};

/** Rows inserted per table across every company, for the module's summary. */
export class Tally {
  private readonly counts = new Map<string, number>();
  add(table: string, n: number) {
    this.counts.set(table, (this.counts.get(table) ?? 0) + n);
  }
  toString() {
    const parts = [...this.counts].filter(([, n]) => n > 0).map(([t, n]) => `${n} ${t}`);
    return parts.length ? parts.join(", ") : "nothing new";
  }
}

/** Inserts in batches so a hosted database gets a few large statements, never one per row. */
export async function insertAll<T>(rows: T[], insert: (batch: T[]) => Promise<{ count: number }>, size = 1000) {
  let count = 0;
  for (let i = 0; i < rows.length; i += size) count += (await insert(rows.slice(i, i + size))).count;
  return count;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const clock = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
export const addMinutes = (d: Date, minutes: number) => new Date(d.getTime() + minutes * 60_000);
export const addSeconds = (d: Date, seconds: number) => new Date(d.getTime() + seconds * 1000);

/** A moment in working hours (India time) on that day, between `from` and `to` given as minutes after midnight. */
export const workTime = (r: Rng, day: string, from = 9 * 60 + 30, to = 18 * 60 + 30) => at(day, clock(r.int(from, to)));

/** The person had joined by that day. */
export const joinedBy = (e: Emp, day: string) => dayKey(e.startDate) <= day;

export const userIdsOf = (list: Emp[]) => list.map((e) => e.userId);

export const isHrOrAdmin = (e: Emp) => e.role === "HR_ADMIN" || e.role === "SUPER_ADMIN";

/** HR people of the company, or its admin when it has no HR admin. */
export const hrDesk = (org: Org) => (org.hr.length ? org.hr : [org.admin]);

/** The people who report to this manager. */
export const reportsOf = (org: Org, manager: Emp) => org.employees.filter((e) => e.managerId === manager.id);

/** A stable address for each person, as a home broadband or office line would give. */
export function ipFor(e: Emp, office: boolean) {
  let h = 0;
  for (const ch of e.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return office ? `103.21.${(h % 4) + 58}.${(h % 200) + 20}` : `49.${36 + (h % 8)}.${(h >>> 8) % 250}.${(h >>> 16) % 250}`;
}

/** Fills {0}, {1}, … with first names and {team}/{company} with the given words. */
export function fill(text: string, names: string[], words: Record<string, string> = {}) {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => {
    const i = Number(key);
    if (Number.isInteger(i)) return names[i % Math.max(names.length, 1)] ?? whole;
    return words[key] ?? whole;
  });
}

export const inr = (amount: number) => `₹${Math.round(amount).toLocaleString("en-IN")}`;
