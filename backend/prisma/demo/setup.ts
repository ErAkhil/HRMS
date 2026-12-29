import type { FillModule } from "./fill";
import { addAssets } from "./setup-assets";
import { addApprovalChains, addOffices, addSchedules, addShifts, addSubscriptionAndSettings, addWorkflows } from "./setup-config";
import { addExitChecklists, addInvitations, addOnboarding, addPreferences, addSignupRequests } from "./setup-lifecycle";
import { addDocuments, addLetters } from "./setup-records";
import { loadSetupOrgs } from "./setup-shared";

const COUNTERS = [
  "offices", "schedules", "shifts", "chains", "workflows", "subscriptions", "templates", "letters", "documents",
  "assets", "asset history", "onboarding", "exit checklists", "invitations", "preferences",
] as const;

export const setup: FillModule = {
  name: "setup",
  run: async (ctx) => {
    const totals = Object.fromEntries(COUNTERS.map((c) => [c, 0])) as Record<(typeof COUNTERS)[number], number>;
    for (const s of await loadSetupOrgs(ctx)) {
      totals.offices += await addOffices(ctx, s);
      totals.schedules += await addSchedules(ctx, s);
      totals.shifts += await addShifts(ctx, s);
      totals.chains += await addApprovalChains(ctx, s);
      totals.workflows += await addWorkflows(ctx, s);
      totals.subscriptions += await addSubscriptionAndSettings(ctx, s);
      const letters = await addLetters(ctx, s);
      totals.templates += letters.templates;
      totals.letters += letters.letters;
      totals.documents += await addDocuments(ctx, s);
      const assets = await addAssets(ctx, s);
      totals.assets += assets.assets;
      totals["asset history"] += assets.history;
      totals.onboarding += await addOnboarding(ctx, s);
      totals["exit checklists"] += await addExitChecklists(ctx, s);
      totals.invitations += await addInvitations(ctx, s);
      totals.preferences += await addPreferences(ctx, s);
    }
    const signups = await addSignupRequests(ctx);
    return [...COUNTERS.map((c) => `${totals[c]} ${c}`), `${signups} signup requests`].join(", ");
  },
};
