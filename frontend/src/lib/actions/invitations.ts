"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { api } from "@/lib/api-client";
import { refusalMessage } from "@/lib/api-refusal";
import { clientAddressHeaders } from "@/lib/client-address";
import { requireRole } from "@/lib/session";

export type InvitationStatus = "none" | "pending" | "expired" | "accepted";
export type SkipReason = "owner" | "inactive" | "signed_in";

export type UserInvitation = {
  userId: string;
  invitationId: string;
  status: InvitationStatus;
  lastSentAt: string;
  expiresAt: string;
  sentCount: number;
};

/** `notInvited` counts the whole company: active people who never signed in and hold no usable invitation. */
export type InvitationOverview = { items: UserInvitation[]; notInvited: number };

/** `failed` counts people whose email could not be sent; their link is closed, so they can be invited again. */
export type SendResult =
  | { ok: true; sent: number; failed: number; skipped: { id: string; reason: SkipReason }[]; remaining?: number }
  | { ok: false; error: string };

type ActionResult = { ok: true } | { ok: false; error: string };

function failure(err: unknown, message: string): { ok: false; error: string } {
  unstable_rethrow(err);
  return { ok: false, error: err instanceof Error ? err.message : message };
}

const userIds = z.array(z.string().min(1).max(50)).min(1).max(500);

export async function getInvitationOverview(ids: string[]): Promise<InvitationOverview> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = z.array(z.string().min(1).max(50)).max(100).safeParse(ids);
  if (!parsed.success) throw new Error("Too many people on one page");
  return api.get<InvitationOverview>(`/invitations/status?userIds=${encodeURIComponent(parsed.data.join(","))}`);
}

/** Emails each person a link to choose their password; people who already signed in are skipped. */
export async function sendInvitations(ids: string[]): Promise<SendResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = userIds.safeParse([...new Set(ids)]);
  if (!parsed.success) return { ok: false, error: "Choose between 1 and 500 people" };
  try {
    const result = await api.post<{ sent: number; failed: number; skipped: { id: string; reason: SkipReason }[] }>("/invitations", { userIds: parsed.data });
    revalidatePath("/admin/users");
    return { ok: true, ...result };
  } catch (err) {
    return failure(err, "Could not send the invitations");
  }
}

export async function inviteEveryone(): Promise<SendResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    const result = await api.post<{ sent: number; failed: number; skipped: { id: string; reason: SkipReason }[]; remaining: number }>("/invitations/everyone");
    revalidatePath("/admin/users");
    return { ok: true, ...result };
  } catch (err) {
    return failure(err, "Could not send the invitations");
  }
}

export async function revokeInvitation(invitationId: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.post<unknown>(`/invitations/${encodeURIComponent(invitationId)}/revoke`);
  } catch (err) {
    return failure(err, "Could not cancel the invitation");
  }
  revalidatePath("/admin/users");
  return { ok: true };
}

// The two below are signed out by design: the person opening the link has no password yet.
const API = process.env.API_URL ?? "http://localhost:3001/api/v1";
const token = z.string().regex(/^[A-Za-z0-9_-]{20,100}$/);

export type InvitationCheck =
  | { valid: true; email: string; firstName: string | null; companyName: string; unavailable?: false }
  // `unavailable`: the server didn't answer, so nothing is known about the link.
  | { valid: false; unavailable?: boolean };

export async function checkInvitation(raw: string): Promise<InvitationCheck> {
  const parsed = token.safeParse(raw);
  if (!parsed.success) return { valid: false };
  try {
    const res = await fetch(`${API}/invitations/accept/check?token=${encodeURIComponent(parsed.data)}`, {
      headers: await clientAddressHeaders(),
      cache: "no-store",
    });
    if (!res.ok) return { valid: false, unavailable: res.status === 429 || res.status >= 500 };
    return (await res.json()) as InvitationCheck;
  } catch {
    return { valid: false, unavailable: true };
  }
}

export async function acceptInvitation(data: { token: string; password: string }): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  const parsed = z.object({ token, password: z.string().min(8).max(72) }).safeParse(data);
  if (!parsed.success) return { ok: false, error: "This invitation link is invalid. Ask your HR admin to send a new one." };
  try {
    const res = await fetch(`${API}/invitations/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await clientAddressHeaders()) },
      body: JSON.stringify(parsed.data),
      cache: "no-store",
    });
    if (res.ok) return { ok: true, email: ((await res.json()) as { email: string }).email };
    if (res.status === 429) return { ok: false, error: "Too many tries. Please wait a minute and try again." };
    return { ok: false, error: await refusalMessage(res, "Could not accept the invitation") };
  } catch {
    return { ok: false, error: "Could not reach the server. Please try again." };
  }
}
