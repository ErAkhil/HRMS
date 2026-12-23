import Link from "next/link";
import type { SeatWarning } from "@/lib/actions/employees";

const PLAN_NAMES: Record<SeatWarning["plan"], string> = { BASIC: "Basic", PRO: "Pro", PRO_PLUS: "Pro+", PRO_MAX: "Pro Max" };

/** Amber note after adding people when the plan is nearly or over full. */
export function SeatWarningNote({ seats }: Readonly<{ seats: SeatWarning | null }>) {
  if (!seats || seats.limit === null) return null;
  return (
    <p role="status" className="rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
      You&apos;re using {seats.used} of {seats.limit} seats on {PLAN_NAMES[seats.plan]}
      {seats.overLimit ? ", past the plan's limit" : ""} — <Link href="/upgrade" className="font-medium underline">upgrade soon</Link>.
    </p>
  );
}

/** A refusal from the API, with a way to upgrade when the reason is a full plan. */
export function ActionError({ error, seatLimit }: Readonly<{ error: string | null; seatLimit?: boolean }>) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-400">
      {error}
      {seatLimit && (
        <> <Link href="/upgrade" className="font-medium underline">See plans and upgrade</Link></>
      )}
    </div>
  );
}
