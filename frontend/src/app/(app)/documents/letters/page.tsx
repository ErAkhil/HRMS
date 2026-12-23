import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { getIssuedLetters, getLetterTemplates } from "@/lib/actions/documents";
import { lastPageOf, pageParam } from "@/lib/paging";
import { orElse } from "@/lib/or-else";
import { LettersClient } from "./_components/letters-client";
import { lettersHref, type LetterFilters } from "./_components/letters-href";

export const metadata = { title: "HR letters" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

export default async function LettersPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const [, sp] = await Promise.all([requireRole("SUPER_ADMIN", "HR_ADMIN"), searchParams]);
  const filters: LetterFilters = {
    page: pageParam(sp.page),
    employeeId: one(sp.employee).slice(0, 50) || undefined,
    who: one(sp.who).slice(0, 100) || undefined,
  };

  const [templates, issued] = await Promise.all([
    getLetterTemplates().catch(orElse(null)),
    getIssuedLetters(filters).catch(orElse(null)),
  ]);
  if (issued && issued.page > lastPageOf(issued)) redirect(lettersHref({ ...filters, page: lastPageOf(issued) }));

  return <LettersClient templates={templates} issued={issued} filters={filters} />;
}
