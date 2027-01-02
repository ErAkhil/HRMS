"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

const HR = ["SUPER_ADMIN", "HR_ADMIN"] as const;

export type FilingWarning = { employeeCode: string; name: string; issue: string };
export type FilingFile = { fileName: string; content: string; rows: number; warnings: FilingWarning[] };
export type RunFilingKind = "ecr" | "esi" | "pt";
export type TdsReturnPart = "challans" | "deductees" | "salary";

export type TdsChallan = {
  id: string;
  month: number;
  year: number;
  bsrCode: string;
  /** YYYY-MM-DD */
  depositDate: string;
  challanSerial: string;
  tax: number;
  interest: number;
  fee: number;
};

export type TdsReturn = {
  fy: number;
  quarter: number;
  months: { month: number; year: number; runId: string | null; tds: number; people: number; challan: TdsChallan | null }[];
  deductor: { name: string; tan: string | null; pan: string | null; address: string | null };
  totals: { tds: number; deposited: number };
  warnings: FilingWarning[];
  ready: boolean;
};

type FileResult = { ok: true; file: FilingFile } | { ok: false; error: string };

const runPath = (runId: string) => `/payroll/runs/${encodeURIComponent(runId)}`;

export async function getRunFiling(runId: string, kind: RunFilingKind): Promise<FileResult> {
  await requireRole(...HR);
  if (!["ecr", "esi", "pt"].includes(kind)) return { ok: false, error: "Unknown file" };
  try {
    return { ok: true, file: await api.get<FilingFile>(`${runPath(runId)}/filings/${kind}`) };
  } catch (err) {
    return actionFailure(err, "Could not make the file");
  }
}

export async function getTdsChallan(runId: string): Promise<TdsChallan | null> {
  await requireRole(...HR);
  // A null answer arrives as an empty body.
  return (await api.get<TdsChallan | null>(`${runPath(runId)}/tds-challan`)) ?? null;
}

const amount = (label: string) => z.number().min(0, `${label} cannot be negative`).max(100_000_000);

const challanSchema = z.object({
  bsrCode: z.string().regex(/^\d{7}$/, "The BSR code has 7 digits"),
  depositDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the deposit date"),
  challanSerial: z.string().regex(/^\d{5}$/, "The challan serial has 5 digits"),
  tax: amount("Tax"),
  interest: amount("Interest").optional(),
  fee: amount("Fee").optional(),
});

export type TdsChallanInput = z.infer<typeof challanSchema>;

export async function saveTdsChallan(runId: string, data: TdsChallanInput): Promise<ActionResult> {
  await requireRole(...HR);
  const parsed = challanSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the challan details" };
  try {
    await api.put<unknown>(`${runPath(runId)}/tds-challan`, parsed.data);
  } catch (err) {
    return actionFailure(err, "Could not save the challan");
  }
  revalidatePath("/payroll/statutory");
  revalidatePath("/payroll/tds-returns");
  return { ok: true };
}

export async function deleteTdsChallan(runId: string): Promise<ActionResult> {
  await requireRole(...HR);
  try {
    await api.delete<unknown>(`${runPath(runId)}/tds-challan`);
  } catch (err) {
    return actionFailure(err, "Could not remove the challan");
  }
  revalidatePath("/payroll/statutory");
  revalidatePath("/payroll/tds-returns");
  return { ok: true };
}

export async function getTdsReturn(fy: number, quarter: number): Promise<TdsReturn> {
  await requireRole(...HR);
  return api.get<TdsReturn>(`/payroll/tds-returns?fy=${Math.trunc(fy)}&quarter=${Math.trunc(quarter)}`);
}

export async function getTdsReturnFile(fy: number, quarter: number, part: TdsReturnPart): Promise<FileResult> {
  await requireRole(...HR);
  if (!["challans", "deductees", "salary"].includes(part)) return { ok: false, error: "Unknown file" };
  try {
    const file = await api.get<FilingFile>(`/payroll/tds-returns/file?fy=${Math.trunc(fy)}&quarter=${Math.trunc(quarter)}&part=${part}`);
    return { ok: true, file };
  } catch (err) {
    return actionFailure(err, "Could not make the file");
  }
}
