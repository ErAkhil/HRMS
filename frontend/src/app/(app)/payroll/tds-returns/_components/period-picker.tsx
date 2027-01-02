"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { fyLabel, fyOptions } from "@/lib/actions/tax-types";

const QUARTERS = [
  { value: 1, label: "Q1 · Apr to Jun" },
  { value: 2, label: "Q2 · Jul to Sep" },
  { value: 3, label: "Q3 · Oct to Dec" },
  { value: 4, label: "Q4 · Jan to Mar" },
];

export function PeriodPicker({ fy, quarter, currentFy }: Readonly<{ fy: number; quarter: number; currentFy: number }>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function go(nextFy: number, nextQuarter: number) {
    startTransition(() => router.push(`/payroll/tds-returns?fy=${nextFy}&quarter=${nextQuarter}`, { scroll: false }));
  }

  const years = fyOptions(currentFy).includes(fy) ? fyOptions(currentFy) : [...fyOptions(currentFy), fy];
  return (
    <div className="flex flex-wrap items-center gap-3" aria-busy={isPending}>
      <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
        Financial year
        <select value={fy} onChange={(e) => go(Number(e.target.value), quarter)} className="input-field h-9">
          {years.map((y) => <option key={y} value={y}>{fyLabel(y)}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
        Quarter
        <select value={quarter} onChange={(e) => go(fy, Number(e.target.value))} className="input-field h-9">
          {QUARTERS.map((q) => <option key={q.value} value={q.value}>{q.label}</option>)}
        </select>
      </label>
    </div>
  );
}
