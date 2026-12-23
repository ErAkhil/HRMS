import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/session";
import { getAllDocuments, getIssuedLetters, getMyDocuments } from "@/lib/actions/documents";
import { lastPageOf, pageParam } from "@/lib/paging";
import { orElse } from "@/lib/or-else";
import { DocumentsClient } from "./_components/documents-client";
import { asCategory, asStatus, documentsHref, type HrDocumentFilters } from "./_components/document-options";

export const metadata = { title: "Documents" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

export default async function DocumentsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const [user, sp] = await Promise.all([requireAuth(), searchParams]);
  const isHr = user.role === "HR_ADMIN" || user.role === "SUPER_ADMIN";

  const filters: HrDocumentFilters = {
    page: pageParam(sp.page),
    employeeId: one(sp.employee).slice(0, 50) || undefined,
    who: one(sp.who).slice(0, 100) || undefined,
    category: asCategory(one(sp.category)),
    status: asStatus(one(sp.status)),
  };

  // For HR the letters filter keeps this list to their own; the company-wide one is on the letters page.
  const [mine, letters, hrData] = await Promise.all([
    getMyDocuments().catch(orElse(null)),
    user.employeeId ? getIssuedLetters({ employeeId: user.employeeId }).catch(orElse(null)) : Promise.resolve(null),
    isHr ? getAllDocuments(filters).catch(orElse(null)) : Promise.resolve(null),
  ]);

  if (hrData && hrData.page > lastPageOf(hrData)) redirect(documentsHref({ ...filters, page: lastPageOf(hrData) }));

  return <DocumentsClient mine={mine} letters={letters} isHr={isHr} hr={isHr ? { data: hrData, filters } : null} />;
}
