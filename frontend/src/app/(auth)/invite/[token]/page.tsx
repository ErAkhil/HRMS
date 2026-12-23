import Link from "next/link";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { checkInvitation } from "@/lib/actions/invitations";
import { AcceptInviteForm } from "./_components/accept-invite-form";

export const metadata = { title: "Join your team" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invitation = await checkInvitation(token);

  if (invitation.unavailable) {
    return (
      <AuthCardShell title="We can't open your invitation right now" subtitle="Your link hasn't been used up. Please try again in a moment.">
        {/* A plain link to the same page, so trying again asks the server afresh. */}
        <a href={`/invite/${encodeURIComponent(token)}`} className="flex h-11 items-center justify-center rounded-xl bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700">
          Try again
        </a>
      </AuthCardShell>
    );
  }

  if (!invitation.valid) {
    return (
      <AuthCardShell title="This invitation can't be used" subtitle="It may have expired, been replaced by a newer email, or already been used.">
        <div className="grid gap-4 text-sm text-slate-600 dark:text-slate-300">
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
            Ask your HR admin to resend your invitation. Links work once and expire after 7 days.
          </p>
          <p>Already set your password? Sign in instead.</p>
          <Link href="/login" className="flex h-11 items-center justify-center rounded-xl bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700">
            Go to sign in
          </Link>
        </div>
      </AuthCardShell>
    );
  }

  return (
    <AuthCardShell
      title={`Join ${invitation.companyName}`}
      subtitle={`${invitation.firstName ? `Welcome, ${invitation.firstName}! ` : ""}Choose a password to finish setting up your account.`}
    >
      <AcceptInviteForm token={token} email={invitation.email} />
    </AuthCardShell>
  );
}
