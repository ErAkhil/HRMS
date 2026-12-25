"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { getPlanSeats, type PlanSeats } from "@/lib/actions/plan";

const LABELS: Record<PlanSeats["plan"], string> = { BASIC: "Basic", PRO: "Pro", PRO_PLUS: "Pro+", PRO_MAX: "Pro Max" };
const URGENT_DAYS = 3;

/** Lives in the header, which stays mounted between pages, so the trial is fetched once per page load. */
export function TrialBanner() {
  const { data: session } = useSession();
  const role = session?.user?.role;
  const isAdmin = role === "HR_ADMIN" || role === "SUPER_ADMIN";
  const [trial, setTrial] = useState<PlanSeats["trial"]>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    // A background read: if it fails, the banner just doesn't show.
    void getPlanSeats().then((seats) => { if (live) setTrial(seats?.trial ?? null); }).catch(() => undefined);
    return () => { live = false; };
  }, [isAdmin]);

  if (!isAdmin || !trial) return null;
  const urgent = trial.daysLeft <= URGENT_DAYS;
  const left = trial.daysLeft === 0 ? "ends today" : `${trial.daysLeft} day${trial.daysLeft === 1 ? "" : "s"} left`;

  return (
    <div
      role="status"
      data-testid="trial-banner"
      className={`flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-medium ${urgent ? "bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200" : "bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:text-primary-300"}`}
    >
      <span>{LABELS[trial.plan]} trial — {left}{urgent ? ". Your company moves to Basic when it ends." : ""}</span>
      <span aria-hidden="true">·</span>
      <Link href="/upgrade" className="font-semibold underline underline-offset-2">See plans</Link>
    </div>
  );
}
