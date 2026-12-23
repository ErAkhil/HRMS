"use server";

import { unstable_rethrow } from "next/navigation";
import { requireAuth } from "@/lib/session";
import { api } from "@/lib/api-client";

export type PlanName = "BASIC" | "PRO" | "PRO_PLUS" | "PRO_MAX";

export type PlanSeats = {
  plan: PlanName;
  /** Null on unlimited plans. */
  limit: number | null;
  used: number;
  grace: number;
  warn: boolean;
  overLimit: boolean;
  blocked: boolean;
  remainingBeforeBlock: number | null;
  trial: { plan: PlanName; trialEndsAt: string; daysLeft: number } | null;
};

/** Seats and trial for HR and super admins; null for everyone else or when it can't be loaded, so callers just hide it. */
export async function getPlanSeats(): Promise<PlanSeats | null> {
  const user = await requireAuth();
  if (user.role !== "HR_ADMIN" && user.role !== "SUPER_ADMIN") return null;
  try {
    return await api.get<PlanSeats>("/plan/seats");
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}
