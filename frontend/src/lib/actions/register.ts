"use server";

import { z } from "zod";
import { refusalMessage } from "@/lib/api-refusal";
import { clientAddressHeaders } from "@/lib/client-address";

const API = process.env.API_URL ?? "http://localhost:3001/api/v1";

export type StartResult = { ok: true; token: string; resendAfterSeconds: number } | { ok: false; error: string };
export type SignupResult = { ok: true; resendAfterSeconds: number } | { ok: false; error: string };
export type VerifyResult = { ok: true } | { ok: false; error: string };

const email = z.string().trim().toLowerCase().email("Please enter a valid email");

const startSchema = z.object({
  companyName: z.string().trim().min(2, "Company name must be at least 2 characters").max(100),
  firstName: z.string().trim().min(1, "First name is required").max(50),
  lastName: z.string().trim().min(1, "Last name is required").max(50),
  email,
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  timezone: z.string().max(64).optional(),
});

const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Please go back and start again");
const verifySchema = z.object({ email, token, code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from the email") });

async function post(path: string, body: unknown): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const failed = "Something went wrong. Please try again.";
  try {
    const res = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await clientAddressHeaders()) },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    if (res.ok) return { ok: true, data: (await res.json().catch(() => ({}))) as unknown };
    if (res.status === 429) return { ok: false, error: "Too many tries. Please wait a minute and try again." };
    return { ok: false, error: await refusalMessage(res, failed) };
  } catch {
    // Only the network can fail here, and "fetch failed" means nothing to a visitor.
    return { ok: false, error: failed };
  }
}

function resendDelay(data: unknown) {
  const seconds = (data as { resendAfterSeconds?: unknown }).resendAfterSeconds;
  return typeof seconds === "number" ? seconds : 30;
}

/** Signed-out by design: this is how a new company's first admin arrives. */
export async function startSignup(data: z.input<typeof startSchema>): Promise<StartResult> {
  const parsed = startSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };
  const res = await post("/auth/signup/start", parsed.data);
  if (!res.ok) return res;
  const issued = z.object({ token }).safeParse(res.data);
  if (!issued.success) return { ok: false, error: "Something went wrong. Please try again." };
  return { ok: true, token: issued.data.token, resendAfterSeconds: resendDelay(res.data) };
}

export async function resendSignupCode(data: { email: string; token: string }): Promise<SignupResult> {
  const parsed = z.object({ email, token }).safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };
  const res = await post("/auth/signup/resend", parsed.data);
  return res.ok ? { ok: true, resendAfterSeconds: resendDelay(res.data) } : res;
}

export async function verifySignup(data: z.input<typeof verifySchema>): Promise<VerifyResult> {
  const parsed = verifySchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid code" };
  const res = await post("/auth/signup/verify", parsed.data);
  return res.ok ? { ok: true } : res;
}
