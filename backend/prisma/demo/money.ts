import type { FillModule } from "./fill";
import { planAtLeast } from "./growth-text";
import { fillClaims } from "./money-claims";
import { fillPayroll } from "./money-payroll";

/** Payroll and claims are PRO features (payroll.controller.ts, reimbursements.controller.ts); BASIC companies get neither. */
export const money: FillModule = {
  name: "money",
  run: async (ctx) => {
    const notes: string[] = [];
    for (const org of ctx.orgs) {
      if (!planAtLeast(org.plan, "PRO")) {
        notes.push(`${org.name}: skipped (${org.plan})`);
        continue;
      }
      const pay = await fillPayroll(ctx.db, org);
      const claims = await fillClaims(ctx.db, org, ctx.today);
      notes.push(`${org.name}: ${pay.runs} runs, ${pay.slips} payslips, ${claims.claims} claims, ${claims.audits} audit entries`);
    }
    return notes.join("; ");
  },
};
