import type { DocumentCategory, DocumentFilters, LetterKind } from "@/lib/actions/documents";

export const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  ID_PROOF: "ID proof",
  ADDRESS_PROOF: "Address proof",
  EDUCATION: "Education",
  EXPERIENCE: "Experience",
  BANK: "Bank",
  POLICY: "Policy",
  TAX_PROOF: "Tax proof",
  OTHER: "Other",
};

export const CATEGORIES = Object.keys(CATEGORY_LABELS) as DocumentCategory[];

export const KIND_LABELS: Record<LetterKind, string> = {
  OFFER: "Offer",
  APPOINTMENT: "Appointment",
  EXPERIENCE: "Experience",
  RELIEVING: "Relieving",
  SALARY_CERTIFICATE: "Salary certificate",
  CUSTOM: "Custom",
};

export const KINDS = Object.keys(KIND_LABELS) as LetterKind[];

export const ACCEPTED_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"] as const;
export type AcceptedType = (typeof ACCEPTED_TYPES)[number];
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

export const asCategory = (value: unknown): DocumentCategory | undefined =>
  typeof value === "string" && value in CATEGORY_LABELS ? (value as DocumentCategory) : undefined;

export const asStatus = (value: unknown): DocumentFilters["status"] =>
  value === "verified" || value === "unverified" ? value : undefined;

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** HR filters live in the URL; `who` only labels the chosen person. */
export type HrDocumentFilters = DocumentFilters & { who?: string };

export function documentsHref({ page = 1, employeeId, who, category, status }: HrDocumentFilters) {
  const params = new URLSearchParams();
  if (employeeId) params.set("employee", employeeId);
  if (employeeId && who) params.set("who", who);
  if (category) params.set("category", category);
  if (status) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/documents${query ? `?${query}` : ""}`;
}
