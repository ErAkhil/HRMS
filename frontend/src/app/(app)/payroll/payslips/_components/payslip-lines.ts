import type { MyPayslip, PayslipTaxDetail } from "@/lib/actions/payroll";
import type { TaxBreakdown } from "@/lib/actions/tax-types";

export type PayslipData = MyPayslip;
export type Line = { label: string; amount: number };

export const isStatutory = (p: PayslipData) => p.taxRegime != null;

export function earnings(p: PayslipData): Line[] {
  return [
    { label: "Basic Salary", amount: p.basicSalary },
    { label: "HRA", amount: p.hra },
    { label: "Allowances", amount: p.allowances },
  ];
}

/** Old payslips list only what they deducted then; ESI and professional tax appear when there is an amount. */
export function deductions(p: PayslipData): Line[] {
  const lines: Line[] = [
    { label: "Provident Fund", amount: p.pfDeduction },
    { label: "Income Tax (TDS)", amount: p.taxDeduction },
  ];
  if (p.esiDeduction > 0) lines.push({ label: "ESI", amount: p.esiDeduction });
  if (p.professionalTax > 0) lines.push({ label: "Professional Tax", amount: p.professionalTax });
  if (p.otherDeductions > 0) lines.push({ label: "Other Deductions", amount: p.otherDeductions });
  return lines;
}

export const totalDeductions = (p: PayslipData) => deductions(p).reduce((sum, l) => sum + l.amount, 0);

export function employerLines(p: PayslipData): Line[] {
  const lines: Line[] = [
    { label: "Employer EPF", amount: p.pfEmployer },
    { label: "Employer EPS (pension)", amount: p.epsEmployer },
  ];
  if (p.esiEmployer > 0) lines.push({ label: "Employer ESI", amount: p.esiEmployer });
  return lines;
}

const isBreakdown = (v: unknown): v is TaxBreakdown =>
  typeof v === "object" && v !== null && typeof (v as TaxBreakdown).totalTax === "number" && Array.isArray((v as TaxBreakdown).deductions);

/** The yearly breakdown stored with the payslip; null when there is none. It is stored JSON, so it is checked. */
export function taxBreakdownOf(detail: PayslipTaxDetail | null): TaxBreakdown | null {
  return detail && isBreakdown(detail.breakdown) ? detail.breakdown : null;
}

/** From the year's tax to this month's TDS; empty when the stored detail lacks the numbers. */
export function tdsSpreadLines(detail: PayslipTaxDetail | null, taxDeduction: number): Line[] {
  if (!detail || typeof detail.monthsLeft !== "number" || typeof detail.paidBefore?.tds !== "number") return [];
  const lines: Line[] = [
    { label: "Tax already deducted this year", amount: detail.paidBefore.tds },
    { label: `Spread over ${detail.monthsLeft} month${detail.monthsLeft === 1 ? "" : "s"} left, due this month`, amount: detail.tdsDue },
  ];
  if (taxDeduction < detail.tdsDue) lines.push({ label: "Deducted (pay after other deductions was lower)", amount: taxDeduction });
  return lines;
}
