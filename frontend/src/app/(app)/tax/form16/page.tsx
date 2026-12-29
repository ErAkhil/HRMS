import Link from "next/link";
import { requireAuth } from "@/lib/session";
import { orElse } from "@/lib/or-else";
import { companyToday } from "@/lib/company-today";
import { getMyForm16 } from "@/lib/actions/tax";
import { fyLabel, fyOfDay, fyParam } from "@/lib/actions/tax-types";
import { Form16View } from "../_components/form16-view";

export const metadata = { title: "My Form 16" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function MyForm16Page({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  await requireAuth();
  const [sp, today] = await Promise.all([searchParams, companyToday()]);
  const fy = fyParam(sp.fy, fyOfDay(today.year, today.month));
  const form = await getMyForm16(fy).catch(orElse(null));

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href={`/tax?fy=${fy}`} className="hover:text-primary-600">My tax</Link>
            <span>/</span>
            <span>Form 16</span>
          </div>
          <h1 className="page-title">Yearly tax statement · {fyLabel(fy)}</h1>
          <p className="text-muted">Tax on what was actually paid. For a year still running it covers the months paid so far.</p>
        </div>
      </div>
      {form ? (
        <Form16View form={form} />
      ) : (
        <div className="card card-p text-sm text-dark-5 dark:text-dark-6">Couldn&apos;t load your statement. Please try again.</div>
      )}
    </div>
  );
}
