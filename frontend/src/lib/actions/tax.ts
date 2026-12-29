"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/session";
import { api } from "@/lib/api-client";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";
import { TAX_SECTIONS, type Form16, type MyTax, type TaxRegime } from "./tax-types";

// Base64 of a 2 MB file; the backend checks the decoded size and content again.
const MAX_BASE64 = Math.ceil((2 * 1024 * 1024) / 3) * 4;

export async function getMyTax(fy: number): Promise<MyTax> {
  await requireAuth();
  return api.get<MyTax>(`/tax/me?fy=${fy}`);
}

export async function getMyForm16(fy: number): Promise<Form16> {
  await requireAuth();
  return api.get<Form16>(`/tax/me/form16?fy=${fy}`);
}

/** Only for the current financial year: the API allows one change until the company cut-off. */
export async function setMyRegime(regime: TaxRegime): Promise<ActionResult> {
  await requireAuth();
  if (regime !== "NEW" && regime !== "OLD") return { ok: false, error: "Choose the new or the old regime" };
  try {
    await api.put<unknown>("/tax/me/regime", { regime });
  } catch (err) {
    return actionFailure(err, "Could not change your regime");
  }
  revalidatePath("/tax");
  return { ok: true };
}

const declarationSchema = z.object({
  fy: z.number().int().min(2000).max(2100),
  section: z.enum(TAX_SECTIONS as [string, ...string[]]),
  amount: z.number().min(1, "Enter an amount of at least 1").max(99_999_999, "The amount is too large"),
  description: z.string().trim().max(500).optional(),
  metroCity: z.boolean().optional(),
  landlordPan: z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, "Landlord PAN looks like ABCDE1234F").optional(),
  documentId: z.string().min(1).max(64).optional(),
});

export type DeclarationInput = z.infer<typeof declarationSchema>;

export async function addDeclaration(data: DeclarationInput): Promise<ActionResult> {
  await requireAuth();
  const parsed = declarationSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid declaration" };
  try {
    await api.post<unknown>("/tax/me/declarations", parsed.data);
  } catch (err) {
    return actionFailure(err, "Could not save the declaration");
  }
  revalidatePath("/tax");
  return { ok: true };
}

export async function updateDeclaration(id: string, data: DeclarationInput): Promise<ActionResult> {
  await requireAuth();
  const parsed = declarationSchema.omit({ fy: true }).safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid declaration" };
  try {
    await api.patch<unknown>(`/tax/me/declarations/${encodeURIComponent(id)}`, parsed.data);
  } catch (err) {
    return actionFailure(err, "Could not save the declaration");
  }
  revalidatePath("/tax");
  return { ok: true };
}

export async function deleteDeclaration(id: string): Promise<ActionResult> {
  await requireAuth();
  try {
    await api.delete<unknown>(`/tax/me/declarations/${encodeURIComponent(id)}`);
  } catch (err) {
    return actionFailure(err, "Could not delete the declaration");
  }
  revalidatePath("/tax");
  return { ok: true };
}

const proofSchema = z.object({
  name: z.string().trim().min(1, "Give the proof a name").max(120),
  fileName: z.string().min(1).max(255),
  mimeType: z.enum(["application/pdf", "image/png", "image/jpeg", "image/webp"], { error: "Upload a PDF, PNG, JPEG or WEBP file" }),
  dataBase64: z.string().min(1).max(MAX_BASE64, "The file is larger than 2 MB"),
});

/** Files the proof under the caller's own documents (category TAX_PROOF) and gives back its id for the declaration. */
export async function uploadTaxProof(
  data: z.infer<typeof proofSchema>,
): Promise<{ ok: true; id: string; name: string } | { ok: false; error: string }> {
  await requireAuth();
  const parsed = proofSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid file" };
  try {
    const doc = await api.post<{ id: string; name: string }>("/documents", { ...parsed.data, category: "TAX_PROOF" });
    revalidatePath("/documents");
    return { ok: true, id: doc.id, name: doc.name };
  } catch (err) {
    return actionFailure(err, "Could not upload the proof");
  }
}
