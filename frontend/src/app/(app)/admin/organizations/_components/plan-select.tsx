"use client";

import { useOptimistic, useTransition } from "react";
import { updateOrgPlan, type Org } from "@/lib/actions/organizations";
import type { Plan } from "@/types/domain";
import { PLAN_COLORS, PLAN_LABELS, PLAN_OPTIONS } from "./plan-labels";
import { runAction } from "@/lib/run-action";

interface Props {
  org: Org;
  onNotice: (message: string) => void;
}

export function PlanSelect({ org, onNotice }: Readonly<Props>) {
  const [isPending, startTransition] = useTransition();
  const [plan, showPlan] = useOptimistic(org.plan);

  function handleChange(next: Plan) {
    startTransition(async () => {
      showPlan(next);
      const result = await runAction(() => updateOrgPlan({ orgId: org.id, plan: next }));
      onNotice(result.ok ? `${org.name} is now on ${PLAN_LABELS[next]}` : result.message);
    });
  }

  return (
    <select
      aria-label={`Plan for ${org.name}`}
      value={plan}
      disabled={isPending}
      onChange={(e) => handleChange(e.target.value as Plan)}
      className={`rounded-full border-0 px-2.5 py-1 text-[11px] font-semibold focus:ring-1 focus:ring-primary-300 ${PLAN_COLORS[plan]}`}
    >
      {PLAN_OPTIONS.map((p) => <option key={p} value={p}>{PLAN_LABELS[p]}</option>)}
    </select>
  );
}
