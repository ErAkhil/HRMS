"use server";

import { requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import { toActionError } from "./utils";

export type ActivityRow = { id: string; at: string; user: string; email: string; action: string; area: string; status: number; ipAddress: string | null };
export type ActivityPage = { rows: ActivityRow[]; total: number; page: number; pageSize: number; areas: string[]; users: { id: string; name: string }[] };
export type ActivityFilters = { userId?: string; area?: string; outcome?: "ok" | "failed"; from?: string; to?: string; page?: number };

export async function getActivity(filters: ActivityFilters): Promise<ActivityPage> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  try {
    return await api.get<ActivityPage>(`/activity${params.size ? `?${params}` : ""}`);
  } catch (err) {
    throw toActionError(err);
  }
}
