"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import type { UserFilters, UserPage } from "@/lib/actions/admin";
import { inviteEveryone, type InvitationOverview } from "@/lib/actions/invitations";
import { UserRolesTable } from "../../_components/user-roles-table";
import { runAction } from "@/lib/run-action";

type Props = { data: UserPage; filters: UserFilters; invitations: InvitationOverview };

export function AdminUsersClient({ data, filters, invitations }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [pending, startTransition] = useTransition();
  const waiting = invitations.notInvited;

  function inviteAll() {
    startTransition(async () => {
      const outcome = await runAction(() => inviteEveryone());
      if (!outcome.ok) { setToast(outcome.message); return; }
      const result = outcome.data;
      const more = result.remaining && !result.failed ? ` ${result.remaining} more still to invite: press the button again.` : "";
      const failed = result.failed ? ` ${result.failed} could not be emailed and still ${result.failed === 1 ? "needs" : "need"} an invitation.` : "";
      setToast(`${result.sent} ${result.sent === 1 ? "invitation" : "invitations"} emailed.${failed}${more}`);
      router.refresh();
    });
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">User Management</h1>
          <p className="mt-0.5 text-muted">
            {data.userCount} users in your company · {waiting > 0 ? `${waiting} not yet invited` : "everyone has been invited or has signed in"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/employees" className="btn-secondary">+ Add people</Link>
          <button
            type="button"
            onClick={inviteAll}
            disabled={pending || waiting === 0}
            title="Emails a link to choose a password to every active person who has never signed in and has no open invitation"
            className="btn-primary disabled:opacity-60"
          >
            {pending ? "Sending…" : `Invite everyone not yet signed in${waiting > 0 ? ` (${waiting})` : ""}`}
          </button>
        </div>
      </div>

      <UserRolesTable data={data} filters={filters} invitations={invitations.items} />
      <Toast message={toast} />
    </div>
  );
}
