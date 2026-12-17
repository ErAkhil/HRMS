import type { ApprovalTrailStep } from "@/lib/actions/leave";

const BADGE: Record<ApprovalTrailStep["status"], { cls: string; label: string }> = {
  WAITING: { cls: "badge-gray", label: "Waiting" },
  PENDING: { cls: "badge-warning", label: "Pending" },
  APPROVED: { cls: "badge-success", label: "Approved" },
  REJECTED: { cls: "badge-error", label: "Rejected" },
  SKIPPED: { cls: "badge-gray", label: "Skipped" },
};

function who(step: ApprovalTrailStep) {
  if (step.auto) return "Approved automatically";
  if (!step.decidedBy) return null;
  return step.onBehalfOf ? `${step.decidedBy} (for ${step.onBehalfOf})` : step.decidedBy;
}

export function ApprovalTrail({ trail }: Readonly<{ trail: ApprovalTrailStep[] }>) {
  return (
    <div className="rounded-lg bg-gray-1 p-3 dark:bg-dark-3">
      <p className="mb-2 text-xs font-medium text-dark-5 dark:text-dark-6">Approval steps</p>
      <ol className="space-y-2">
        {trail.map((step) => (
          <li key={step.level} className="text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-dark dark:text-white">{step.level}. {step.label}</span>
              <span className={BADGE[step.status].cls}>{BADGE[step.status].label}</span>
            </div>
            {who(step) && <p className="text-xs text-dark-5 dark:text-dark-6">{who(step)}</p>}
            {step.note && <p className="text-xs italic text-dark-5 dark:text-dark-6">&quot;{step.note}&quot;</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}
