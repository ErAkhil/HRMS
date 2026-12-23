import Link from "next/link";

export type InviteOutcome = { sent: number } | { error: string };

/** What happened to the invitation emails after people were added; adding them never depends on it. */
export function InvitationNote({ outcome, who }: Readonly<{ outcome: InviteOutcome; who?: string }>) {
  if ("error" in outcome) {
    return (
      <p role="alert" className="rounded-lg bg-rose-50 px-4 py-2.5 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-400">
        Saved, but the invitation could not be sent: {outcome.error} Resend it from{" "}
        <Link href="/admin/users" className="font-medium underline">Users &amp; Roles</Link>.
      </p>
    );
  }
  const text = outcome.sent === 0
    ? "No invitation was sent."
    : who && outcome.sent === 1 ? `Invitation sent to ${who}.` : `${outcome.sent} invitations sent.`;
  return <p role="status" className="rounded-lg bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300">{text}</p>;
}
