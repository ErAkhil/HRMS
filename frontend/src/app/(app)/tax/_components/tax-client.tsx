"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { fyLabel, fyOptions, rupees, type MyTax } from "@/lib/actions/tax-types";
import { RegimeCard } from "./regime-card";
import { EstimateCompare } from "./estimate-compare";
import { DeclarationsCard } from "./declarations-card";

interface Props {
  tax: MyTax | null;
  fy: number;
  currentFy: number;
  hasProfile: boolean;
}

function PriorIncomeCard({ prior }: Readonly<{ prior: NonNullable<MyTax["priorIncome"]> }>) {
  return (
    <div className="card card-p">
      <h2 className="section-title">Income earlier this year</h2>
      <p className="text-muted mb-3">Entered by HR for months paid outside Monja. It counts towards this year&apos;s tax.</p>
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {([["Gross pay", prior.gross], ["Tax deducted", prior.tds], ["PF", prior.pf], ["Professional tax", prior.professionalTax]] as const).map(([label, v]) => (
          <div key={label}>
            <dt className="text-dark-5 dark:text-dark-6">{label}</dt>
            <dd className="font-semibold text-dark dark:text-white">{rupees(v)}</dd>
          </div>
        ))}
      </dl>
      {prior.note && <p className="mt-2 text-xs text-dark-5 dark:text-dark-6">{prior.note}</p>}
    </div>
  );
}

export function TaxClient({ tax, fy, currentFy, hasProfile }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [isPending, startTransition] = useTransition();

  return (
    <div className="page-container" aria-busy={isPending}>
      <div className="page-header">
        <div>
          <h1 className="page-title">My tax</h1>
          <p className="text-muted">Your income tax regime, estimate and tax-saving declarations</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Financial year" value={fy} className="input-field h-9"
            onChange={(e) => startTransition(() => router.push(`/tax?fy=${e.target.value}`, { scroll: false }))}>
            {fyOptions(currentFy).map((y) => <option key={y} value={y}>{fyLabel(y)}</option>)}
          </select>
          {tax && <Link href={`/tax/form16?fy=${fy}`} className="btn-secondary">Form 16 / yearly statement</Link>}
        </div>
      </div>

      {!hasProfile && (
        <div className="card empty-state"><p className="empty-state-text">Your account has no employee profile, so there is no tax to show.</p></div>
      )}
      {hasProfile && !tax && (
        <div className="card card-p text-sm text-dark-5 dark:text-dark-6">Couldn&apos;t load your tax details. Please try again.</div>
      )}
      {tax && (
        <>
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <RegimeCard tax={tax} isCurrentFy={fy === currentFy} onMessage={setToast} />
            </div>
            <div className="lg:col-span-8">
              <EstimateCompare tax={tax} />
            </div>
          </div>
          {tax.priorIncome && <PriorIncomeCard prior={tax.priorIncome} />}
          <DeclarationsCard tax={tax} onMessage={setToast} />
        </>
      )}
      <Toast message={toast} />
    </div>
  );
}
