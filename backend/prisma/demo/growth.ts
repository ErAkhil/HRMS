import type { FillModule } from "./fill";
import { fillEngagement } from "./growth-engagement";
import { fillLearning } from "./growth-learning";
import { fillPerformance } from "./growth-performance";
import { fillRecruitment, fillTalent } from "./growth-recruitment";
import { planAtLeast } from "./growth-text";

/** Each feature only for companies whose plan has it (@MinPlan on its controller). */
export const growth: FillModule = {
  name: "growth",
  run: async (ctx) => {
    const notes: string[] = [];
    for (const org of ctx.orgs) {
      const parts: string[] = [];
      if (planAtLeast(org.plan, "PRO")) {
        const p = await fillPerformance(ctx.db, org, ctx.today);
        const e = await fillEngagement(ctx.db, org, ctx.today);
        parts.push(`${p.reviews} reviews, ${p.goals} goals, ${e.surveys} surveys (${e.participations}/${e.responses} answers), ${e.kudos} kudos`);
      }
      if (planAtLeast(org.plan, "PRO_PLUS")) {
        const l = await fillLearning(ctx.db, org, ctx.today);
        const r = await fillRecruitment(ctx.db, org, ctx.today);
        parts.push(`${l.courses} courses, ${l.enrollments} enrolments, ${l.certifications} certificates, ${r.jobs} jobs, ${r.candidates} candidates`);
      }
      notes.push(`${org.name}: ${parts.join(", ") || `skipped (${org.plan})`}`);
    }
    notes.push(`${await fillTalent(ctx.db, ctx.today)} talent introductions`);
    return notes.join("; ");
  },
};
