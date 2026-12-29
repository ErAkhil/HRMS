import type { Plan } from "@prisma/client";
import { dayKey, type Ctx, type Emp, type Org } from "./context";

export type Person = Emp & {
  code: string; endDate: string | null; exitReason: string | null; startKey: string;
  manager: { firstName: string; lastName: string } | null;
};

export type SetupOrg = {
  org: Org;
  /** Everyone, leavers included, by employee code. */
  people: Person[];
  active: Person[];
  /** User id of whoever does HR work: the first HR admin, else the admin. */
  hrUserId: string;
  hrName: string;
};

const PLANS: Plan[] = ["BASIC", "PRO", "PRO_PLUS", "PRO_MAX"];
export const hasPlan = (org: Org, min: Plan) => PLANS.indexOf(org.plan) >= PLANS.indexOf(min);

export const isDemo = (id: string) => id.startsWith("demo_");
export const prefixOf = (slug: string) => slug.replace(/[^a-z]/g, "").slice(0, 3).toUpperCase();

export async function loadSetupOrgs(ctx: Ctx): Promise<SetupOrg[]> {
  return Promise.all(ctx.orgs.map(async (org) => {
    const rows = await ctx.db.employee.findMany({
      where: { orgId: org.id },
      select: { id: true, employeeCode: true, endDate: true, exitReason: true, manager: { select: { firstName: true, lastName: true } } },
    });
    const extra = new Map(rows.map((r) => [r.id, r]));
    const people: Person[] = org.everyone.map((e) => {
      const x = extra.get(e.id);
      return {
        ...e, code: x?.employeeCode ?? "", endDate: x?.endDate ? dayKey(x.endDate) : null, exitReason: x?.exitReason ?? null,
        startKey: dayKey(e.startDate), manager: x?.manager ?? null,
      };
    });
    const active = people.filter((p) => p.isActive);
    const hr = org.hr.find((h) => h.id !== org.admin.id) ?? org.hr[0] ?? org.admin;
    return { org, people, active, hrUserId: hr.userId, hrName: hr.name };
  }));
}
