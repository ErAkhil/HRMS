import { NAV_DATA } from "@/components/layout/sidebar/data";
import type { Plan, UserRole } from "@/types/domain";

type Rule = { roles?: readonly UserRole[]; minPlan?: Plan };

const PLAN_RANK: Record<Plan, number> = { BASIC: 0, PRO: 1, PRO_PLUS: 2, PRO_MAX: 3 };
const ADMINS: UserRole[] = ["SUPER_ADMIN", "HR_ADMIN"];

// Pages that exist but have no sidebar entry; without these they would inherit a parent's looser rule.
const EXTRA_RULES: Record<string, Rule> = {
  "/pages/settings": { roles: ADMINS },
  "/employees/profile": { roles: ["SUPER_ADMIN", "HR_ADMIN", "MANAGER"] },
  "/upgrade/invoices": { roles: ADMINS },
};

type NavNode = { url?: string; roles?: readonly string[]; minPlan?: string; items?: readonly NavNode[] };

function collect(nodes: readonly NavNode[], inherited: Rule, out: Record<string, Rule>) {
  for (const node of nodes) {
    const rule: Rule = {
      roles: (node.roles as UserRole[] | undefined) ?? inherited.roles,
      minPlan: (node.minPlan as Plan | undefined) ?? inherited.minPlan,
    };
    if (node.url) out[node.url] = rule;
    if (node.items?.length) collect(node.items, rule, out);
  }
}

const RULES: Record<string, Rule> = (() => {
  const out: Record<string, Rule> = {};
  for (const section of NAV_DATA) collect(section.items as readonly NavNode[], {}, out);
  return { ...out, ...EXTRA_RULES };
})();

const PATHS_BY_LENGTH = Object.keys(RULES).sort((a, b) => b.length - a.length);

export type RouteAccess = "allowed" | "forbidden" | "upgrade";

/** Same rules the sidebar uses to show/hide links, enforced for direct URL access. */
export function checkRouteAccess(pathname: string, role: UserRole | undefined, plan: Plan | undefined): RouteAccess {
  const match = PATHS_BY_LENGTH.find((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!match) return "allowed";
  const rule = RULES[match];
  if (rule.roles && (!role || !rule.roles.includes(role))) return "forbidden";
  if (rule.minPlan && PLAN_RANK[plan ?? "BASIC"] < PLAN_RANK[rule.minPlan]) return "upgrade";
  return "allowed";
}
