"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { OrgUser } from "@/lib/actions/admin";
import { revokeInvitation, sendInvitations, type UserInvitation } from "@/lib/actions/invitations";
import { runAction } from "@/lib/run-action";

const SKIPPED: Record<string, string> = {
  signed_in: "already signed in, so they use their own password",
  inactive: "is inactive",
  owner: "is the platform owner",
};

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { day: "numeric", month: "short" });

type Props = { user: OrgUser; invitation: UserInvitation | undefined; onNotice: (message: string) => void };

/** Invitation state for one account, with the send, resend and cancel actions. */
export function InviteCell({ user, invitation, onNotice }: Readonly<Props>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (user.lastLoginAt) return <span className="text-xs text-dark-5 dark:text-dark-6">Joined</span>;
  if (!user.isActive || user.isOwner) return <span className="text-xs text-dark-5 dark:text-dark-6">—</span>;

  const status = invitation?.status ?? "none";

  function send() {
    startTransition(async () => {
      const outcome = await runAction(() => sendInvitations([user.id]));
      if (!outcome.ok) { onNotice(outcome.message); return; }
      const result = outcome.data;
      const skipped = result.skipped[0];
      if (result.failed) {
        onNotice(`The invitation to ${user.email} could not be emailed. Please try again later.`);
        router.refresh();
        return;
      }
      onNotice(skipped ? `Not sent: ${user.name} ${SKIPPED[skipped.reason] ?? "can't be invited"}.` : `Invitation emailed to ${user.email}.`);
      router.refresh();
    });
  }

  function cancel() {
    if (!invitation) return;
    startTransition(async () => {
      const result = await runAction(() => revokeInvitation(invitation.invitationId));
      onNotice(result.ok ? "Invitation cancelled. The emailed link no longer works." : result.message);
      if (result.ok) router.refresh();
    });
  }

  const action = "rounded px-2 py-0.5 text-xs font-semibold transition-colors disabled:opacity-50";

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {status === "pending" && invitation && (
        <span className="badge badge-info" title={`Sent ${invitation.sentCount} ${invitation.sentCount === 1 ? "time" : "times"}`}>
          Invited · until <span suppressHydrationWarning>{shortDate(invitation.expiresAt)}</span>
        </span>
      )}
      {status === "expired" && <span className="badge badge-warning">Invite expired</span>}
      {status === "accepted" && <span className="badge badge-success">Accepted</span>}
      {status === "none" && <span className="badge badge-gray">Not invited</span>}

      {status !== "accepted" && (
        <button type="button" onClick={send} disabled={pending} className={`${action} text-primary-600 hover:bg-primary-50 dark:text-primary-400 dark:hover:bg-primary-900/20`}>
          {pending ? "…" : status === "none" ? "Send invite" : "Resend"}
        </button>
      )}
      {status === "pending" && (
        <button type="button" onClick={cancel} disabled={pending} className={`${action} text-dark-5 hover:bg-gray-2 dark:text-dark-6 dark:hover:bg-dark-3`}>
          Cancel
        </button>
      )}
    </div>
  );
}
