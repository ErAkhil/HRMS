"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import { toActionError } from "./utils";

export type ActionResult = { ok: true } | { ok: false; error: string };

export type ApproverRole = "MANAGER" | "HR_ADMIN" | "SUPER_ADMIN";
export type ChainStep = { kind: "MANAGER" | "ROLE" | "USER"; role: ApproverRole | null; userId: string | null; autoApprove: boolean };
export type ApprovalChain = { id: string; name: string; isDefault: boolean; employeeCount: number; steps: ChainStep[] };
export type ApproverPerson = { id: string; name: string; role: string; title: string | null };
export type ChainEmployee = { id: string; firstName: string; lastName: string; title: string; approvalChainId: string | null; department: { name: string } | null };
export type ChainsOverview = { chains: ApprovalChain[]; approvers: ApproverPerson[]; employees: ChainEmployee[] };

export type Delegation = {
  id: string;
  from: { id: string; name: string };
  to: { id: string; name: string };
  startDate: string;
  endDate: string;
  note: string | null;
  state: "active" | "upcoming" | "ended" | "cancelled";
  canCancel: boolean;
};

/** Lets the sign-out redirect of an expired session through instead of turning it into a message. */
function message(err: unknown, fallback: string) {
  unstable_rethrow(err);
  return err instanceof Error ? err.message : fallback;
}

function refresh() {
  revalidatePath("/leave/approval-chains");
  revalidatePath("/leave/delegations");
  revalidatePath("/leave/approvals");
}

export async function getApprovalChains(): Promise<ChainsOverview> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    return await api.get<ChainsOverview>("/leave/approval-chains");
  } catch (err) {
    throw toActionError(err);
  }
}

const stepSchema = z.object({
  kind: z.enum(["MANAGER", "ROLE", "USER"]),
  role: z.enum(["MANAGER", "HR_ADMIN", "SUPER_ADMIN"]).nullable(),
  userId: z.string().min(1).nullable(),
  autoApprove: z.boolean(),
});
const chainSchema = z.object({
  name: z.string().trim().min(1).max(60),
  isDefault: z.boolean().optional(),
  steps: z.array(stepSchema).min(1).max(3),
});
export type ChainInput = z.infer<typeof chainSchema>;

export async function saveApprovalChain(data: ChainInput, id?: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = chainSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Give the chain a name and 1 to 3 levels" };
  const body = {
    ...parsed.data,
    steps: parsed.data.steps.map((s) => ({
      kind: s.kind,
      ...(s.kind === "ROLE" && s.role ? { role: s.role } : {}),
      ...(s.kind === "USER" && s.userId ? { userId: s.userId } : {}),
      autoApprove: s.autoApprove,
    })),
  };
  try {
    if (id) await api.put<unknown>(`/leave/approval-chains/${encodeURIComponent(id)}`, body);
    else await api.post<unknown>("/leave/approval-chains", body);
  } catch (err) {
    return { ok: false, error: message(err, "Could not save the chain") };
  }
  refresh();
  return { ok: true };
}

export async function deleteApprovalChain(id: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.delete<unknown>(`/leave/approval-chains/${encodeURIComponent(id)}`);
  } catch (err) {
    return { ok: false, error: message(err, "Could not delete the chain") };
  }
  refresh();
  return { ok: true };
}

export async function assignApprovalChain(chainId: string | null, employeeIds: string[]): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = z.array(z.string().min(1)).min(1).max(1000).safeParse(employeeIds);
  if (!parsed.success) return { ok: false, error: "Pick at least one employee" };
  try {
    await api.post<unknown>("/leave/approval-chains/assign", { chainId, employeeIds: parsed.data });
  } catch (err) {
    return { ok: false, error: message(err, "Could not assign the chain") };
  }
  refresh();
  return { ok: true };
}

export async function getDelegations(): Promise<{ delegations: Delegation[]; people: ApproverPerson[] }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  try {
    return await api.get<{ delegations: Delegation[]; people: ApproverPerson[] }>("/leave/delegations");
  } catch (err) {
    throw toActionError(err);
  }
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const delegationSchema = z.object({
  fromUserId: z.string().min(1).optional(),
  toUserId: z.string().min(1),
  startDate: day,
  endDate: day,
  note: z.string().trim().max(300).optional(),
});

export async function createDelegation(data: z.infer<typeof delegationSchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  const parsed = delegationSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Choose a stand-in and both dates" };
  try {
    await api.post<unknown>("/leave/delegations", { ...parsed.data, note: parsed.data.note || undefined });
  } catch (err) {
    return { ok: false, error: message(err, "Could not create the handover") };
  }
  refresh();
  return { ok: true };
}

export async function cancelDelegation(id: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  try {
    await api.patch<unknown>(`/leave/delegations/${encodeURIComponent(id)}/cancel`);
  } catch (err) {
    return { ok: false, error: message(err, "Could not cancel the handover") };
  }
  refresh();
  return { ok: true };
}
