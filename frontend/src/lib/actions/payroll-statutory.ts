"use server";

import { requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";

const HR = ["SUPER_ADMIN", "HR_ADMIN"] as const;

export type StatutoryRow = {
  employeeId: string;
  name: string;
  employeeCode: string;
  uan: string | null;
  esiNumber: string | null;
  pan: string | null;
  gross: number;
  pfWage: number;
  pfEmployee: number;
  pfEmployer: number;
  eps: number;
  esiEmployee: number;
  esiEmployer: number;
  professionalTax: number;
  tds: number;
};

export type RunStatutory = {
  month: number;
  year: number;
  pf: { members: number; employee: number; employerEpf: number; employerEps: number; total: number };
  esi: { members: number; employee: number; employer: number; total: number };
  professionalTax: { location: string; state: string | null; people: number; amount: number }[];
  tds: { people: number; total: number };
  rows: StatutoryRow[];
};

export async function getRunStatutory(runId: string): Promise<RunStatutory> {
  await requireRole(...HR);
  return api.get<RunStatutory>(`/payroll/runs/${encodeURIComponent(runId)}/statutory`);
}
