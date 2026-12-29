"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAuth, requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import type { Page } from "@/lib/paging";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

export type DocumentCategory = "ID_PROOF" | "ADDRESS_PROOF" | "EDUCATION" | "EXPERIENCE" | "BANK" | "POLICY" | "TAX_PROOF" | "OTHER";
export type LetterKind = "OFFER" | "APPOINTMENT" | "EXPERIENCE" | "RELIEVING" | "SALARY_CERTIFICATE" | "CUSTOM";

export type DocumentItem = {
  id: string;
  employeeId: string | null;
  category: DocumentCategory;
  name: string;
  fileName: string;
  mimeType: string;
  size: number;
  verifiedAt: string | null;
  createdAt: string;
  employee: { firstName: string; lastName: string; employeeCode: string } | null;
};

export type MyDocuments = { mine: DocumentItem[]; company: DocumentItem[]; hasProfile: boolean };
export type DocumentFilters = { page?: number; employeeId?: string; category?: DocumentCategory; status?: "verified" | "unverified" };
export type DocumentsPage = Page<DocumentItem> & { unverified: number };

const CATEGORIES = ["ID_PROOF", "ADDRESS_PROOF", "EDUCATION", "EXPERIENCE", "BANK", "POLICY", "TAX_PROOF", "OTHER"] as const;
const KINDS = ["OFFER", "APPOINTMENT", "EXPERIENCE", "RELIEVING", "SALARY_CERTIFICATE", "CUSTOM"] as const;
const HR = ["SUPER_ADMIN", "HR_ADMIN"] as const;
// Base64 of a 2 MB file; the backend checks the decoded size and content again.
const MAX_BASE64 = Math.ceil((2 * 1024 * 1024) / 3) * 4;

export async function getMyDocuments(): Promise<MyDocuments> {
  await requireAuth();
  return api.get<MyDocuments>("/documents/mine");
}

export async function getAllDocuments(filters: DocumentFilters = {}): Promise<DocumentsPage> {
  await requireRole(...HR);
  const params = new URLSearchParams({ page: String(filters.page ?? 1) });
  if (filters.employeeId) params.set("employeeId", filters.employeeId);
  if (filters.category) params.set("category", filters.category);
  if (filters.status) params.set("status", filters.status);
  return api.get<DocumentsPage>(`/documents?${params}`);
}

const uploadSchema = z.object({
  category: z.enum(CATEGORIES),
  name: z.string().trim().min(1, "Give the document a name").max(120),
  fileName: z.string().min(1).max(255),
  mimeType: z.enum(["application/pdf", "image/png", "image/jpeg", "image/webp"], { error: "Upload a PDF, PNG, JPEG or WEBP file" }),
  dataBase64: z.string().min(1).max(MAX_BASE64, "The file is larger than 2 MB"),
  employeeId: z.string().max(50).optional(),
  company: z.boolean().optional(),
});

export async function uploadDocument(data: z.infer<typeof uploadSchema>): Promise<ActionResult> {
  await requireAuth();
  const parsed = uploadSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid file" };
  try {
    await api.post<unknown>("/documents", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to upload the document");
  }
  revalidatePath("/documents");
  return { ok: true };
}

export async function verifyDocument(id: string): Promise<ActionResult> {
  await requireRole(...HR);
  try {
    await api.patch<unknown>(`/documents/${encodeURIComponent(id)}/verify`);
  } catch (err) {
    return actionFailure(err, "Failed to verify the document");
  }
  revalidatePath("/documents");
  return { ok: true };
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  await requireAuth();
  try {
    await api.delete<unknown>(`/documents/${encodeURIComponent(id)}`);
  } catch (err) {
    return actionFailure(err, "Failed to delete the document");
  }
  revalidatePath("/documents");
  return { ok: true };
}

// ─── Letters ─────────────────────────────────────────────────────────────────

export type LetterTemplate = { id: string; name: string; kind: LetterKind; body: string; updatedAt: string };
export type IssuedLetterItem = {
  id: string;
  kind: LetterKind;
  title: string;
  issuedAt: string;
  employeeId: string;
  employee: { firstName: string; lastName: string; employeeCode: string };
};
export type IssuedLetter = {
  id: string;
  kind: LetterKind;
  title: string;
  body: string;
  issuedAt: string;
  employeeName: string;
  companyName: string;
  issuerName: string;
};
export type LetterPerson = { id: string; name: string; code: string; title: string; isActive: boolean };
export type LetterPreview = { title: string; kind: LetterKind; body: string };

export async function getLetterTemplates(): Promise<LetterTemplate[]> {
  await requireRole(...HR);
  return api.get<LetterTemplate[]>("/letters/templates");
}

const templateSchema = z.object({
  name: z.string().trim().min(1, "Give the template a name").max(120),
  kind: z.enum(KINDS),
  body: z.string().trim().min(1, "Write the letter text").max(20_000, "The letter is too long"),
});

export async function saveLetterTemplate(data: z.infer<typeof templateSchema>, id?: string): Promise<ActionResult> {
  await requireRole(...HR);
  const parsed = templateSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid template" };
  try {
    if (id) await api.patch<unknown>(`/letters/templates/${encodeURIComponent(id)}`, parsed.data);
    else await api.post<unknown>("/letters/templates", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to save the template");
  }
  revalidatePath("/documents/letters");
  return { ok: true };
}

export async function deleteLetterTemplate(id: string): Promise<ActionResult> {
  await requireRole(...HR);
  try {
    await api.delete<unknown>(`/letters/templates/${encodeURIComponent(id)}`);
  } catch (err) {
    return actionFailure(err, "Failed to delete the template");
  }
  revalidatePath("/documents/letters");
  return { ok: true };
}

export async function addStarterTemplates(): Promise<ActionResult> {
  await requireRole(...HR);
  try {
    await api.post<unknown>("/letters/templates/starter");
  } catch (err) {
    return actionFailure(err, "Failed to add the starter templates");
  }
  revalidatePath("/documents/letters");
  return { ok: true };
}

/** The first matches for the letter and document pickers, including people who have left. */
export async function findLetterPeople(search: string): Promise<{ total: number; items: LetterPerson[] }> {
  await requireRole(...HR);
  const params = new URLSearchParams();
  if (search.trim()) params.set("search", search.trim().slice(0, 100));
  return api.get<{ total: number; items: LetterPerson[] }>(`/letters/people?${params}`);
}

const issueSchema = z.object({ employeeId: z.string().min(1, "Choose an employee").max(50), templateId: z.string().min(1, "Choose a template").max(50) });

export async function previewLetter(data: z.infer<typeof issueSchema>): Promise<{ ok: true; preview: LetterPreview } | { ok: false; error: string }> {
  await requireRole(...HR);
  const parsed = issueSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };
  try {
    return { ok: true, preview: await api.post<LetterPreview>("/letters/preview", parsed.data) };
  } catch (err) {
    return actionFailure(err, "Failed to preview the letter");
  }
}

export async function issueLetter(data: z.infer<typeof issueSchema>): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  await requireRole(...HR);
  const parsed = issueSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };
  let id: string;
  try {
    ({ id } = await api.post<{ id: string }>("/letters", parsed.data));
  } catch (err) {
    return actionFailure(err, "Failed to issue the letter");
  }
  revalidatePath("/documents/letters");
  revalidatePath("/documents");
  return { ok: true, id };
}

/** HR gets every issued letter in the company; anyone else only their own. */
export async function getIssuedLetters(filters: { page?: number; employeeId?: string } = {}): Promise<Page<IssuedLetterItem>> {
  await requireAuth();
  const params = new URLSearchParams({ page: String(filters.page ?? 1) });
  if (filters.employeeId) params.set("employeeId", filters.employeeId);
  return api.get<Page<IssuedLetterItem>>(`/letters?${params}`);
}

export async function getIssuedLetter(id: string): Promise<IssuedLetter> {
  await requireAuth();
  return api.get<IssuedLetter>(`/letters/${encodeURIComponent(id)}`);
}
