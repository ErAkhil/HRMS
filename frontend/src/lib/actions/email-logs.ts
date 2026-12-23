"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import { toActionError } from "./utils";

export type EmailLogEntry = {
  id: string;
  to: string;
  cc: string | null;
  subject: string;
  event: string;
  status: "SENT" | "LOGGED" | "FAILED";
  error: string | null;
  createdAt: string;
};

export type EmailLogPage = { configured: boolean; items: EmailLogEntry[] };

export async function getEmailLogs(): Promise<EmailLogPage> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    return await api.get<EmailLogPage>("/email-logs?take=100");
  } catch (err) {
    throw toActionError(err);
  }
}

export type TestEmailResult = { ok: true } | { ok: false; error: string };

export async function sendTestEmail(): Promise<TestEmailResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.post<unknown>("/email-logs/test");
    revalidatePath("/admin/emails");
    return { ok: true };
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Could not send the test email" };
  }
}
