"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { Pagination } from "@/components/ui/pagination";
import { runAction } from "@/lib/run-action";
import { setEmployeeRegime } from "@/lib/actions/tax-admin";
import { fyLabel, fyOptions, rupees, type TaxPeopleFilters, type TaxPerson, type TaxRegime } from "@/lib/actions/tax-types";
import type { Page } from "@/lib/paging";
import { PriorIncomeModal } from "./prior-income-modal";
import { taxPeopleHref } from "./tax-people-href";

interface Props {
  data: Page<TaxPerson>;
  filters: TaxPeopleFilters;
  currentFy: number;
  ownEmployeeId: string | null;
  loadFailed: boolean;
}

function Filters({ filters, currentFy }: Readonly<{ filters: TaxPeopleFilters; currentFy: number }>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  function apply(form: HTMLFormElement) {
    const data = new FormData(form);
    const href = taxPeopleHref({ fy: Number(data.get("fy")) || currentFy, search: String(data.get("search") ?? "").trim() || undefined });
    startTransition(() => router.push(href, { scroll: false }));
  }
  return (
    <form key={taxPeopleHref({ ...filters, page: 1 })} action="/payroll/tax-people" method="get" role="search" aria-busy={isPending}
      onSubmit={(e) => { e.preventDefault(); apply(e.currentTarget); }} className="flex flex-wrap items-center gap-2">
      <input type="search" name="search" maxLength={100} defaultValue={filters.search} aria-label="Search people"
        placeholder="Search by name or code" className="input-field h-9 min-w-48" />
      <select name="fy" aria-label="Financial year" defaultValue={filters.fy} onChange={(e) => apply(e.currentTarget.form!)} className="input-field h-9">
        {fyOptions(currentFy).map((fy) => <option key={fy} value={fy}>{fyLabel(fy)}</option>)}
      </select>
      <button type="submit" disabled={isPending} className="btn-primary h-9 disabled:opacity-60">{isPending ? "Searching…" : "Search"}</button>
    </form>
  );
}

export function TaxPeopleClient({ data, filters, currentFy, ownEmployeeId, loadFailed }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [saving, setSaving] = useState<string | null>(null);
  const [editing, setEditing] = useState<TaxPerson | null>(null);

  async function changeRegime(person: TaxPerson, regime: TaxRegime) {
    setSaving(person.id);
    const result = await runAction(() => setEmployeeRegime(person.id, filters.fy, regime));
    setSaving(null);
    setToast(result.ok ? `${person.name} is now on the ${regime === "NEW" ? "new" : "old"} regime for ${fyLabel(filters.fy)}` : result.message);
    router.refresh();
  }

  let empty = "";
  if (loadFailed) empty = "Couldn't load people. Please try again.";
  else if (filters.search) empty = "Nobody matches your search.";
  else empty = "Nobody to show for this year.";

  return (
    <div className="card overflow-hidden">
      <div className="page-header divider p-5">
        <div>
          <h3 className="section-title">{fyLabel(filters.fy)}</h3>
          <p className="text-muted">{data.total} people · HR can set anyone&apos;s regime at any time</p>
        </div>
        <Filters filters={filters} currentFy={currentFy} />
      </div>

      {data.items.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-dark-5 dark:text-dark-6">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="thead-row">
                <th className="th">Employee</th>
                <th className="th">Regime</th>
                <th className="th text-right">Declared</th>
                <th className="th text-right">Approved</th>
                <th className="th">Earlier income</th>
                <th className="th" />
              </tr>
            </thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.id} className="tr-body">
                  <td className="td">
                    <p className="font-medium text-dark dark:text-white">{p.name}</p>
                    <p className="text-xs text-dark-5 dark:text-dark-6">
                      {p.employeeCode}{p.pan ? "" : " · no PAN"}{p.isActive ? "" : " · left"}
                    </p>
                  </td>
                  <td className="td">
                    <select aria-label={`Regime for ${p.name}`} value={p.regime} disabled={saving === p.id || p.id === ownEmployeeId}
                      title={p.id === ownEmployeeId ? "Change your own regime from My tax" : undefined}
                      onChange={(e) => changeRegime(p, e.target.value === "OLD" ? "OLD" : "NEW")} className="input-field h-9">
                      <option value="NEW">New</option>
                      <option value="OLD">Old</option>
                    </select>
                  </td>
                  <td className="td text-right">
                    {rupees(p.declared)}
                    {p.pendingReview && <Link href={`/payroll/declarations?fy=${filters.fy}&status=SUBMITTED&search=${encodeURIComponent(p.employeeCode)}`} className="block text-xs text-amber-600 hover:underline dark:text-amber-400">waiting for review</Link>}
                  </td>
                  <td className="td text-right">{rupees(p.approved)}</td>
                  <td className="td">
                    {p.priorIncome ? (
                      <span className="text-xs">{rupees(p.priorIncome.gross)} gross · {rupees(p.priorIncome.tds)} TDS</span>
                    ) : <span className="text-xs text-dark-5 dark:text-dark-6">None</span>}
                  </td>
                  <td className="td">
                    <div className="flex justify-end gap-2">
                      {p.id !== ownEmployeeId && <button onClick={() => setEditing(p)} className="btn-secondary btn-sm">{p.priorIncome ? "Edit earlier income" : "Add earlier income"}</button>}
                      <Link href={`/payroll/tax-people/form16?employee=${encodeURIComponent(p.id)}&fy=${filters.fy}`} className="btn-secondary btn-sm">
                        Form 16
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="px-4"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} hrefFor={(page) => taxPeopleHref({ ...filters, page })} /></div>

      {editing && (
        <PriorIncomeModal key={editing.id} person={editing} fy={filters.fy} onClose={() => setEditing(null)}
          onSaved={(m) => { setEditing(null); setToast(m); router.refresh(); }} />
      )}
      <Toast message={toast} />
    </div>
  );
}
