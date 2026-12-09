import Link from "next/link";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;

  if (!token) {
    return (
      <AuthCardShell title="Reset link missing" subtitle="Open the link from your email, or request a new one.">
        <Link href="/forgot-password" className="flex h-11 items-center justify-center rounded-xl bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700">
          Request a new link
        </Link>
      </AuthCardShell>
    );
  }

  return (
    <AuthCardShell title="Choose a new password" subtitle="You'll be signed out everywhere and can sign in with the new password.">
      <ResetPasswordForm token={token} />
    </AuthCardShell>
  );
}
