import type { ClaimCategory, ClaimStatus } from "@/lib/actions/reimbursements";

export const CLAIM_CATEGORIES: { value: ClaimCategory; label: string }[] = [
  { value: "TRAVEL", label: "Travel" },
  { value: "MEALS", label: "Meals" },
  { value: "EQUIPMENT", label: "Equipment" },
  { value: "MEDICAL", label: "Medical" },
  { value: "TRAINING", label: "Training" },
  { value: "OTHER", label: "Other" },
];

export const CLAIM_STATUSES: { value: ClaimStatus; label: string }[] = [
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
];

export const asCategory = (value: unknown) => CLAIM_CATEGORIES.find((c) => c.value === value)?.value;
export const asStatus = (value: unknown) => CLAIM_STATUSES.find((s) => s.value === value)?.value;
