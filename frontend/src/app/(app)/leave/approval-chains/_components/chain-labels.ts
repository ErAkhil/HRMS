import type { ApproverPerson, ChainStep } from "@/lib/actions/approval-routing";

export const ROLE_LABEL: Record<string, string> = { MANAGER: "Any manager", HR_ADMIN: "HR admin", SUPER_ADMIN: "Super admin" };

export function stepLabel(step: ChainStep, approvers: ApproverPerson[]) {
  if (step.kind === "MANAGER") return "Employee's manager";
  if (step.kind === "ROLE") return step.role ? ROLE_LABEL[step.role] : "Role";
  return approvers.find((a) => a.id === step.userId)?.name ?? "Named person";
}
