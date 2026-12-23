import type { TalentArea, TalentStatus } from "@/lib/actions/careers";

export const AREA_OPTIONS: { value: TalentArea; label: string }[] = [
  { value: "ENGINEERING", label: "Engineering" },
  { value: "DESIGN", label: "Design" },
  { value: "PRODUCT", label: "Product" },
  { value: "HR", label: "HR & People" },
  { value: "SALES", label: "Sales" },
  { value: "CUSTOMER_SUCCESS", label: "Customer success" },
  { value: "MARKETING", label: "Marketing" },
  { value: "MANAGEMENT", label: "Management" },
  { value: "OTHER", label: "Something else" },
];

export const STATUS_OPTIONS: { value: TalentStatus; label: string; badge: string }[] = [
  { value: "NEW", label: "New", badge: "badge-info" },
  { value: "REVIEWED", label: "Reviewed", badge: "badge-warning" },
  { value: "CONTACTED", label: "Contacted", badge: "badge-success" },
  { value: "ARCHIVED", label: "Archived", badge: "badge-gray" },
];

export const areaLabel = (area: string) => AREA_OPTIONS.find((a) => a.value === area)?.label ?? area;
