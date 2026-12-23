"use server";

import { z } from "zod";
import { refusalMessage } from "@/lib/api-refusal";
import { clientAddressHeaders } from "@/lib/client-address";

// Public, unauthenticated flows: the user is by definition not signed in, so there is no requireAuth().
const API = process.env.API_URL ?? "http://localhost:3001/api/v1";

export type PublicActionResult = { ok: true } | { ok: false; error: string };

export async function requestPasswordReset(email: string): Promise<PublicActionResult> {
  const parsed = z.email().safeParse(email.trim());
  if (!parsed.success) return { ok: false, error: "Enter a valid email address" };

  try {
    const res = await fetch(`${API}/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await clientAddressHeaders()) },
      body: JSON.stringify({ email: parsed.data }),
    });
    if (res.status === 429) return { ok: false, error: "Too many requests. Please wait a minute and try again." };
    if (!res.ok) return { ok: false, error: await refusalMessage(res, "Could not send the reset link") };
    return { ok: true };
  } catch {
    return { ok: false, error: "Could not reach the server. Please try again." };
  }
}

const resetSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  newPassword: z.string().min(8).max(72),
});

export async function resetPassword(data: z.infer<typeof resetSchema>): Promise<PublicActionResult> {
  const parsed = resetSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "This reset link is invalid or has expired. Request a new one." };

  try {
    const res = await fetch(`${API}/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await clientAddressHeaders()) },
      body: JSON.stringify(parsed.data),
    });
    if (!res.ok) return { ok: false, error: await refusalMessage(res, "Could not reset the password") };
    return { ok: true };
  } catch {
    return { ok: false, error: "Could not reach the server. Please try again." };
  }
}
