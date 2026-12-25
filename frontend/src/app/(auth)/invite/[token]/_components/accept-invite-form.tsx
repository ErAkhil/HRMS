"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { acceptInvitation } from "@/lib/actions/invitations";
import { NewPasswordFields, isAcceptablePassword } from "@/components/auth/new-password-fields";
import { runAction } from "@/lib/run-action";

export function AcceptInviteForm({ token, email }: { token: string; email: string }) {
  const router = useRouter();
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isAcceptablePassword(next, confirm)) return;
    setError(null);
    startTransition(async () => {
      const result = await runAction(() => acceptInvitation({ token, password: next }));
      if (!result.ok) { setError(result.message); return; }
      // The account exists now: if signing in fails (even on a dropped connection), the login page still works.
      const signedIn = await signIn("credentials", { email: result.data.email, password: next, redirect: false }).catch(() => null);
      if (!signedIn || signedIn.error) {
        router.push("/login");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-800/50">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Your sign-in email</p>
        <p className="mt-0.5 break-all font-semibold text-slate-900 dark:text-white">{email}</p>
      </div>

      <NewPasswordFields next={next} confirm={confirm} onNextChange={setNext} onConfirmChange={setConfirm} />

      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending || !isAcceptablePassword(next, confirm)}
        className="h-11 rounded-xl bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "Setting up your account…" : "Set password & join"}
      </button>

      <p className="text-center text-xs text-slate-500 dark:text-slate-400">
        Already have a password? <Link href="/login" className="font-semibold text-primary-600 hover:text-primary-700">Sign in</Link>
      </p>
    </form>
  );
}
