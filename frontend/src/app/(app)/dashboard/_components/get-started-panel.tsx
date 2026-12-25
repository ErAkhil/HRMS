"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { dismissSetup, restoreSetup, type SetupProgress, type SetupStep } from "@/lib/actions/setup";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";

type Props = { progress: SetupProgress };

function StepItem({ step }: Readonly<{ step: SetupStep }>) {
  return (
    <li data-step={step.key} data-done={step.done} className="flex items-center gap-3 text-sm">
      {step.done ? (
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white" aria-label="Done">
          <svg className="size-3" viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </span>
      ) : (
        <span className="size-5 shrink-0 rounded-full border-2 border-stroke dark:border-dark-3" aria-label="To do" />
      )}
      {step.done ? (
        <span className="text-dark-5 line-through dark:text-dark-6">{step.title}</span>
      ) : (
        <Link href={step.href} className="font-medium text-primary-600 hover:underline dark:text-primary-400">{step.title} →</Link>
      )}
    </li>
  );
}

export function GetStartedPanel({ progress }: Readonly<Props>) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { toast, setToast } = useToast();

  async function toggle(action: typeof dismissSetup) {
    setBusy(true);
    const result = await runAction(() => action());
    setBusy(false);
    if (!result.ok) {
      setToast(result.message);
      return;
    }
    router.refresh();
  }

  if (progress.dismissed) {
    return (
      <div className="flex justify-end">
        <button type="button" disabled={busy} onClick={() => toggle(restoreSetup)} className="text-sm font-medium text-primary-600 hover:underline disabled:opacity-50 dark:text-primary-400">
          Show setup checklist ({progress.doneCount}/{progress.total})
        </button>
        <Toast message={toast} />
      </div>
    );
  }

  const percent = Math.round((progress.doneCount / progress.total) * 100);

  return (
    <section className="card-p" aria-labelledby="get-started-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="get-started-title" className="section-title">Get started</h2>
          <p className="text-muted mt-1">
            {progress.doneCount} of {progress.total} steps done. Finish these to get your company running on Monja.
          </p>
        </div>
        <button type="button" disabled={busy} onClick={() => toggle(dismissSetup)} className="text-sm font-medium text-dark-5 hover:text-dark disabled:opacity-50 dark:text-dark-6 dark:hover:text-white">
          Dismiss
        </button>
      </div>

      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-gray-2 dark:bg-dark-3" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Setup progress">
        <div className="h-full rounded-full bg-primary-600 transition-all" style={{ width: `${percent}%` }} />
      </div>

      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {progress.steps.map((step) => <StepItem key={step.key} step={step} />)}
      </ul>
      <Toast message={toast} />
    </section>
  );
}
