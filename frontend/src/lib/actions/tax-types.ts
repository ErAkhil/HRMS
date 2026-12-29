import type { Page } from "@/lib/paging";

export type TaxRegime = "NEW" | "OLD";
export type TaxSection =
  | "RENT_HRA"
  | "SEC_80C"
  | "SEC_80D"
  | "HOME_LOAN_24B"
  | "NPS_80CCD1B"
  | "EDUCATION_LOAN_80E"
  | "DONATION_80G"
  | "OTHER";
export type DeclarationStatus = "SUBMITTED" | "APPROVED" | "REJECTED";

export const TAX_SECTIONS: readonly TaxSection[] = [
  "RENT_HRA", "SEC_80C", "SEC_80D", "HOME_LOAN_24B", "NPS_80CCD1B", "EDUCATION_LOAN_80E", "DONATION_80G", "OTHER",
];
export const DECLARATION_STATUSES: readonly DeclarationStatus[] = ["SUBMITTED", "APPROVED", "REJECTED"];

export const SECTION_LABELS: Record<TaxSection, string> = {
  RENT_HRA: "Rent paid (HRA)",
  SEC_80C: "80C (PPF, ELSS, LIC, tuition…)",
  SEC_80D: "80D (health insurance)",
  HOME_LOAN_24B: "24(b) home loan interest",
  NPS_80CCD1B: "80CCD(1B) NPS",
  EDUCATION_LOAN_80E: "80E education loan interest",
  DONATION_80G: "80G donations",
  OTHER: "Other",
};

export const asSection = (v: unknown): TaxSection | undefined =>
  TAX_SECTIONS.includes(v as TaxSection) ? (v as TaxSection) : undefined;
export const asDeclarationStatus = (v: unknown): DeclarationStatus | undefined =>
  DECLARATION_STATUSES.includes(v as DeclarationStatus) ? (v as DeclarationStatus) : undefined;

export type TaxBreakdown = {
  regime: TaxRegime;
  grossSalary: number;
  hraExemption: number;
  standardDeduction: number;
  professionalTax: number;
  deductions: { section: string; claimed: number; allowed: number }[];
  taxableIncome: number;
  taxOnIncome: number;
  rebate: number;
  surcharge: number;
  cess: number;
  totalTax: number;
};

export type Declaration = {
  id: string;
  fy: number;
  section: TaxSection;
  amount: number;
  approvedAmount: number | null;
  status: DeclarationStatus;
  description: string | null;
  metroCity: boolean | null;
  landlordPan: string | null;
  documentId: string | null;
  documentName: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

export type PriorIncome = {
  gross: number;
  tds: number;
  pf: number;
  professionalTax: number;
  note: string | null;
  updatedAt: string | null;
};

export type MyTax = {
  fy: number;
  regime: TaxRegime;
  regimeChanges: number;
  canChangeRegime: boolean;
  /** YYYY-MM-DD */
  cutoff: string;
  declarations: Declaration[];
  priorIncome: PriorIncome | null;
  estimate: { new: TaxBreakdown; old: TaxBreakdown; deductedSoFar: number; monthlyTds: number };
};

export type DeclarationReviewItem = Declaration & { employee: { id: string; name: string; employeeCode: string } };
export type DeclarationsPage = Page<DeclarationReviewItem> & { counts: Record<DeclarationStatus, number> };
export type DeclarationFilters = { page?: number; fy: number; status?: DeclarationStatus; search?: string };

export type TaxPerson = {
  id: string;
  name: string;
  employeeCode: string;
  title: string;
  pan: string | null;
  isActive: boolean;
  regime: TaxRegime;
  regimeChanges: number;
  /** Waiting for review or approved. */
  declared: number;
  approved: number;
  pendingReview: boolean;
  priorIncome: PriorIncome | null;
};
export type TaxPeopleFilters = { page?: number; fy: number; search?: string };

export type Form16 = {
  fy: number;
  employer: { name: string; address: string | null; tan: string | null };
  employee: { name: string; employeeCode: string; pan: string | null; title: string | null };
  period: { from: string; to: string };
  breakdown: TaxBreakdown;
  months: { year: number; month: number; gross: number; tds: number; pf: number; esi: number; professionalTax: number }[];
  priorIncome: PriorIncome | null;
  totalTdsDeducted: number;
  quarters: { q: number; tds: number }[];
};

/** FY 2026-27 is 2026: April to March. */
export function fyOfDay(year: number, month: number): number {
  return month >= 4 ? year : year - 1;
}

export const fyLabel = (fy: number) => `FY ${fy}-${String((fy + 1) % 100).padStart(2, "0")}`;

/** A financial year from the URL, kept to a sensible range; anything else is `fallback`. */
export function fyParam(value: string | string[] | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 2000 && n <= fallback + 1 ? n : fallback;
}

export function rupees(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(val);
}

/** This financial year and the two before it, newest first. */
export const fyOptions = (currentFy: number) => [currentFy, currentFy - 1, currentFy - 2];

export const STATUS_BADGE: Record<DeclarationStatus, string> = {
  SUBMITTED: "badge-warning",
  APPROVED: "badge-success",
  REJECTED: "badge-error",
};
