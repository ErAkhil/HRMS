import { SECTION_LABELS, asSection, type TaxBreakdown } from "@/lib/actions/tax-types";

export type BreakdownLine = { label: string; amount: number; kind: "add" | "less" | "total" | "plain" };

const sectionLabel = (section: string) => {
  const known = asSection(section);
  return known ? SECTION_LABELS[known] : section;
};

/** The steps from gross salary to the year's tax, in the order a Form 16 lists them; zero lines are left out. */
export function breakdownLines(b: TaxBreakdown): BreakdownLine[] {
  const lines: BreakdownLine[] = [{ label: "Gross salary", amount: b.grossSalary, kind: "plain" }];
  if (b.hraExemption > 0) lines.push({ label: "HRA exemption", amount: b.hraExemption, kind: "less" });
  if (b.standardDeduction > 0) lines.push({ label: "Standard deduction", amount: b.standardDeduction, kind: "less" });
  if (b.professionalTax > 0) lines.push({ label: "Professional tax", amount: b.professionalTax, kind: "less" });
  for (const d of b.deductions) {
    if (d.allowed > 0) {
      const capped = d.claimed > d.allowed ? ` (claimed ${Math.round(d.claimed).toLocaleString("en-IN")})` : "";
      lines.push({ label: `${sectionLabel(d.section)}${capped}`, amount: d.allowed, kind: "less" });
    }
  }
  lines.push({ label: "Taxable income", amount: b.taxableIncome, kind: "total" });
  lines.push({ label: "Tax on income", amount: b.taxOnIncome, kind: "plain" });
  if (b.rebate > 0) lines.push({ label: "Rebate (section 87A)", amount: b.rebate, kind: "less" });
  if (b.surcharge > 0) lines.push({ label: "Surcharge", amount: b.surcharge, kind: "add" });
  if (b.cess > 0) lines.push({ label: "Health and education cess (4%)", amount: b.cess, kind: "add" });
  lines.push({ label: "Tax for the year", amount: b.totalTax, kind: "total" });
  return lines;
}

export const regimeLabel = (regime: "NEW" | "OLD") => (regime === "NEW" ? "New regime" : "Old regime");
