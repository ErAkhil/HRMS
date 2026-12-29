"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { runAction } from "@/lib/run-action";
import { setMyRegime } from "@/lib/actions/tax";
import { fyLabel, type MyTax } from "@/lib/actions/tax-types";
import { day } from "./form16-print";
import { regimeLabel } from "./tax-breakdown";

interface Props {
  tax: MyTax;
  isCurrentFy: boolean;
  onMessage: (m: string) => void;
}

function changeRule(tax: MyTax, isCurrentFy: boolean): string {
  if (!isCurrentFy) return `This is a past year. Your regime for ${fyLabel(tax.fy)} can only be changed by HR.`;
  if (tax.canChangeRegime) {
    return `You may change your regime once this year, until ${day(tax.cutoff)}. After that, or once you have changed it, only HR can change it.`;
  }
  if (tax.regimeChanges > 0) return "You have already used this year's one change. HR can still change it if needed.";
  return `The cut-off for changing (${day(tax.cutoff)}) has passed. HR can still change it if needed.`;
}

export function RegimeCard({ tax, isCurrentFy, onMessage }: Readonly<Props>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const other = tax.regime === "NEW" ? "OLD" : "NEW";
  const canChange = isCurrentFy && tax.canChangeRegime;

  function change() {
    if (!window.confirm(`Switch to the ${regimeLabel(other).toLowerCase()}? You get one change a year, so you can't switch back yourself.`)) return;
    startTransition(async () => {
      const result = await runAction(() => setMyRegime(other));
      onMessage(result.ok ? `You are now on the ${regimeLabel(other).toLowerCase()}` : result.message);
      if (result.ok) router.refresh();
    });
  }

  return (
    <div className="card card-p h-full space-y-3">
      <h2 className="section-title">My regime</h2>
      <p className="text-2xl font-bold text-dark dark:text-white">{regimeLabel(tax.regime)}</p>
      <p className="text-sm text-dark-5 dark:text-dark-6">{changeRule(tax, isCurrentFy)}</p>
      <div className="rounded-lg bg-gray-1 p-3 text-xs text-dark-5 dark:bg-dark-3 dark:text-dark-6">
        <p><span className="font-semibold">New regime:</span> lower slabs, ₹75,000 standard deduction, no tax up to ₹12 lakh taxable income. Most savings don&apos;t count.</p>
        <p className="mt-1"><span className="font-semibold">Old regime:</span> higher slabs, but rent (HRA), 80C, 80D, home loan interest and other approved savings lower your tax.</p>
      </div>
      {canChange && (
        <button onClick={change} disabled={isPending} className="btn-secondary w-full disabled:opacity-60">
          {isPending ? "Changing…" : `Switch to the ${regimeLabel(other).toLowerCase()}`}
        </button>
      )}
    </div>
  );
}
