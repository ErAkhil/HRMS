import Link from "next/link";
import type { ImportOutcome } from "@/lib/actions/employees";
import { InvitationNote, type InviteOutcome } from "../../_components/invitation-note";
import { SeatWarningNote } from "../../_components/seat-notice";

interface Props {
  outcome: ImportOutcome;
  invite: InviteOutcome | null;
  onAgain: () => void;
}

export function ImportSuccess({ outcome, invite, onAgain }: Readonly<Props>) {
  return (
    <div className="card card-p space-y-3">
      <h2 className="text-lg font-semibold text-dark dark:text-white">{outcome.created} employees added</h2>
      {outcome.departmentsCreated > 0 && (
        <p className="text-sm text-dark-5 dark:text-dark-6">{outcome.departmentsCreated} new departments were created.</p>
      )}
      {invite ? <InvitationNote outcome={invite} /> : (
        <p className="text-sm text-dark-5 dark:text-dark-6">
          No invitations were sent. They can&apos;t sign in until you invite them from{" "}
          <Link href="/admin/users" className="font-medium text-primary-600 underline">Users &amp; Roles</Link>.
        </p>
      )}
      <SeatWarningNote seats={outcome.seatWarning} />
      <div className="flex gap-3">
        <Link href="/employees" className="btn-primary">Go to the directory</Link>
        <button type="button" onClick={onAgain} className="btn-secondary">Import another file</button>
      </div>
    </div>
  );
}
