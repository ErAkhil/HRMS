"use client";

import { useTransition } from "react";
import { resendAdminInvitation } from "@/lib/actions/organizations";
import { runAction } from "@/lib/run-action";

interface Props {
  orgId: string;
  onReplace: () => void;
  onNotice: (message: string) => void;
}

/** For a company whose HR admin never got in, for example because the address was mistyped. */
export function AdminWaitingCard({ orgId, onReplace, onNotice }: Readonly<Props>) {
  const [isPending, startTransition] = useTransition();

  function resend() {
    startTransition(async () => {
      const result = await runAction(() => resendAdminInvitation(orgId));
      if (!result.ok) { onNotice(result.message); return; }
      onNotice(result.data.sent
        ? "Invitation emailed again. The earlier link no longer works."
        : "The invitation could not be emailed. Please try again later.");
    });
  }

  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-500/40 dark:bg-amber-500/10">
      <div>
        <h2 className="section-title">The HR admin hasn&apos;t signed in yet</h2>
        <p className="mt-1 text-muted">Send the invitation again, or name someone else if the address was wrong.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onReplace} disabled={isPending} className="btn-secondary">Name someone else</button>
        <button type="button" onClick={resend} disabled={isPending} className="btn-primary disabled:opacity-60">
          {isPending ? "Sending…" : "Send invitation again"}
        </button>
      </div>
    </section>
  );
}
