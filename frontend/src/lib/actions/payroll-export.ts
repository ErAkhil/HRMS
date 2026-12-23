"use server";

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";

export type PayrollExportResult = { ok: true; filename: string; csv: string } | { ok: false; error: string };

const schema = z.object({ month: z.number().int().min(1).max(12), year: z.number().int().min(2000).max(2100) });

export async function exportPayrollCsv(month: number, year: number): Promise<PayrollExportResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = schema.safeParse({ month, year });
  if (!parsed.success) return { ok: false, error: "Choose a valid month" };
  try {
    const res = await api.get<{ filename: string; csv: string }>(`/attendance/payroll-export?month=${parsed.data.month}&year=${parsed.data.year}`);
    return { ok: true, filename: res.filename, csv: res.csv };
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Could not export payroll" };
  }
}
