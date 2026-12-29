"use server";

import { requireAuth, requireRole } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { api } from "@/lib/api-client";
import type { ActionResult } from "./approval-routing";
import type { TaxBreakdown, TaxRegime } from "./tax-types";

export type SerializedPayrollRun = {
  id: string;
  orgId: string;
  month: number;
  year: number;
  status: string;
  totalGross: number;
  totalNet: number;
  totalDeductions: number;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
  _count: { payslips: number };
};

export type PayslipRow = {
  id: string;
  employeeName: string;
  employeeTitle: string;
  avatarUrl: string | null;
  basicSalary: number;
  hra: number;
  allowances: number;
  grossPay: number;
  taxDeduction: number;
  pfDeduction: number;
  otherDeductions: number;
  netPay: number;
  status: string;
};

export async function getPayrollRuns(): Promise<SerializedPayrollRun[]> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  return api.get<SerializedPayrollRun[]>("/payroll/runs");
}

export async function getLatestRunPayslips(): Promise<PayslipRow[]> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  return api.get<PayslipRow[]>("/payroll/runs/latest/payslips");
}

export type PayrollInsights = {
  hasData: boolean;
  latestTotal: number;
  latestNet: number;
  latestDeductions: number;
  avgSalary: number;
  headcount: number;
  trend: { label: string; total: number; net: number; deductions: number }[];
  deptCosts: { dept: string; count: number; grossTotal: number }[];
};

export type MyPayslip = {
  id: string;
  basicSalary: number;
  hra: number;
  allowances: number;
  grossPay: number;
  taxDeduction: number;
  pfDeduction: number;
  otherDeductions: number;
  netPay: number;
  esiDeduction: number;
  professionalTax: number;
  pfEmployer: number;
  epsEmployer: number;
  esiEmployer: number;
  /** gross + pfEmployer + epsEmployer + esiEmployer */
  employerCost: number;
  /** null on payslips from before statutory payroll; they keep their old numbers. */
  taxRegime: TaxRegime | null;
  taxDetail: PayslipTaxDetail | null;
  createdAt: string;
  payrollRun: { month: number; year: number; status: string };
};

/** How the month's TDS was worked out, stored with statutory payslips (backend TaxDetail in statutory-pay.logic.ts). */
export type PayslipTaxDetail = {
  fy: number;
  regime: TaxRegime;
  pfWage: number;
  esiCovered: boolean;
  paidBefore: { gross: number; tds: number };
  thisMonthGross: number;
  monthlyGross: number;
  futureMonths: number;
  monthsLeft: number;
  projected: { gross: number; basic: number; hra: number; employeePf: number; professionalTax: number };
  breakdown: TaxBreakdown;
  /** TDS the spread asked for; the payslip deducts less only when pay after other deductions cannot cover it. */
  tdsDue: number;
};

export async function getPayrollInsights(): Promise<PayrollInsights> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  return api.get<PayrollInsights>("/payroll/insights");
}

export async function getMyPayslips(): Promise<MyPayslip[]> {
  await requireAuth();
  return api.get<MyPayslip[]>("/payroll/me/payslips");
}

export async function getPayslip(id: string) {
  await requireAuth();
  return api.get<unknown>(`/payroll/payslips/${id}`);
}

export async function runPayroll(month: number, year: number): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.post<unknown>("/payroll/run", { month, year });
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Payroll processing failed" };
  }
  revalidatePath("/payroll");
  return { ok: true };
}

export type PayrollMonthlySummary = {
  month: number;
  year: number;
  totalGross: number;
  totalNet: number;
  totalDeductions: number;
  employeeCount: number;
  status: string;
  processedAt: string | null;
  monthName: string;
};

export async function getPayrollSummaryForMonth(
  month: number,
  year: number
): Promise<PayrollMonthlySummary | null> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    return await api.get<PayrollMonthlySummary>(
      `/payroll/summary/${year}/${month}`
    );
  } catch {
    return null;
  }
}
