"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAuth, requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import type { Page } from "@/lib/paging";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

const ASSET_CATEGORY_VALUES = ["LAPTOP", "MONITOR", "PHONE", "ACCESSORY", "ID_CARD", "FURNITURE", "OTHER"] as const;
export type AssetCategory = (typeof ASSET_CATEGORY_VALUES)[number];
export type AssetStatus = "AVAILABLE" | "ASSIGNED" | "IN_REPAIR" | "RETIRED" | "LOST";
export type SettableAssetStatus = Exclude<AssetStatus, "ASSIGNED">;

type Person = { id: string; firstName: string; lastName: string; employeeCode: string; isActive: boolean };

export type Asset = {
  id: string;
  tag: string;
  name: string;
  category: AssetCategory;
  serialNumber: string | null;
  status: AssetStatus;
  purchaseDate: string | null;
  cost: number | null;
  notes: string | null;
  assignedAt: string | null;
  assignedTo: Person | null;
  heldByFormer: boolean;
};

export type AssetAssignment = {
  id: string;
  assignedAt: string;
  returnedAt: string | null;
  condition: string | null;
  notes: string | null;
  employee: Person;
};

export type AssetDetail = Asset & { history: AssetAssignment[] };

export type AssetCounts = Record<AssetStatus, number> & { heldByFormer: number };
export type AssetsPage = Page<Asset> & { counts: AssetCounts };

export type AssetFilters = {
  page?: number;
  status?: AssetStatus;
  category?: AssetCategory;
  search?: string;
  heldByFormer?: boolean;
};

const assetSchema = z.object({
  tag: z.string().trim().min(1, "Enter a tag").max(50, "Keep the tag under 50 characters"),
  name: z.string().trim().min(2, "Enter a name of at least 2 characters").max(120),
  category: z.enum(ASSET_CATEGORY_VALUES),
  serialNumber: z.string().trim().max(100).optional(),
  purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  cost: z.number().min(0, "Cost can't be negative").max(9_999_999_999.99).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export type AssetInput = z.infer<typeof assetSchema>;

const HR = ["SUPER_ADMIN", "HR_ADMIN"] as const;

export async function getAssets(filters: AssetFilters = {}): Promise<AssetsPage> {
  await requireRole(...HR);
  const params = new URLSearchParams({ page: String(filters.page ?? 1) });
  if (filters.status) params.set("status", filters.status);
  if (filters.category) params.set("category", filters.category);
  if (filters.search) params.set("search", filters.search);
  if (filters.heldByFormer) params.set("heldByFormer", "true");
  return api.get<AssetsPage>(`/assets?${params}`);
}

export async function getMyAssets(): Promise<Asset[]> {
  await requireAuth();
  return api.get<Asset[]>("/assets/mine");
}

export async function getAsset(id: string): Promise<AssetDetail> {
  await requireRole(...HR);
  return api.get<AssetDetail>(`/assets/${encodeURIComponent(id)}`);
}

async function run(call: () => Promise<unknown>, fallback: string): Promise<ActionResult> {
  try {
    await call();
  } catch (err) {
    return actionFailure(err, fallback);
  }
  revalidatePath("/assets");
  return { ok: true };
}

export async function saveAsset(data: AssetInput, id?: string): Promise<ActionResult> {
  await requireRole(...HR);
  const parsed = assetSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };
  return run(
    () => (id ? api.patch<unknown>(`/assets/${encodeURIComponent(id)}`, parsed.data) : api.post<unknown>("/assets", parsed.data)),
    "Failed to save the asset",
  );
}

export async function setAssetStatus(id: string, status: SettableAssetStatus): Promise<ActionResult> {
  await requireRole(...HR);
  return run(() => api.patch<unknown>(`/assets/${encodeURIComponent(id)}/status`, { status }), "Failed to change the status");
}

export async function assignAsset(id: string, employeeId: string, notes?: string): Promise<ActionResult> {
  await requireRole(...HR);
  if (!employeeId) return { ok: false, error: "Choose who receives the asset" };
  return run(
    () => api.post<unknown>(`/assets/${encodeURIComponent(id)}/assign`, { employeeId, ...(notes?.trim() ? { notes: notes.trim().slice(0, 500) } : {}) }),
    "Failed to assign the asset",
  );
}

export async function returnAsset(id: string, condition: string, nextStatus: "AVAILABLE" | "IN_REPAIR"): Promise<ActionResult> {
  await requireRole(...HR);
  return run(
    () => api.post<unknown>(`/assets/${encodeURIComponent(id)}/return`, { nextStatus, ...(condition.trim() ? { condition: condition.trim().slice(0, 500) } : {}) }),
    "Failed to return the asset",
  );
}
