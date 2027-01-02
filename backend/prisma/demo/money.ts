import type { FillModule } from "./fill";
import { planAtLeast } from "./growth-text";
import { fillClaims } from "./money-claims";
import { fillFilings } from "./money-filings";
import { fillPayroll } from "./money-payroll";
import { fillStatutory } from "./money-statutory";

/**
 * Payroll, tax and claims are PRO features (payroll.controller.ts, tax/, reimbursements.controller.ts); BASIC companies get
 * none. Statutory data (tax ids, regimes, declarations) comes first, because payroll reads it.
 */
export const money: FillModule = {
  name: "money",
  run: async (ctx) => {
    const notes: string[] = [];
    for (const org of ctx.orgs) {
      if (!planAtLeast(org.plan, "PRO")) {
        notes.push(`${org.name}: skipped (${org.plan})`);
        continue;
      }
      const st = await fillStatutory(ctx, org);
      const pay = await fillPayroll(ctx.db, org);
      const claims = await fillClaims(ctx.db, org, ctx.today);
      const filings = await fillFilings(ctx, org);
      notes.push(`${org.name}: ${st.offices} office states, ${st.people} people with tax ids, ${st.regimes} regimes, ${st.declarations} declarations (${st.proofs} proofs), ${st.prior.created} prior incomes added and ${st.prior.updated} recomputed, ${pay.runs} runs and ${pay.slips} payslips computed, ${claims.claims} claims, ${claims.audits} audit entries, ${filings.challans} TDS challans`);
    }
    return notes.join("; ");
  },
};
