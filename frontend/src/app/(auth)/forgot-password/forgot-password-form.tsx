"use client";

import { useState } from "react";
import Link from "next/link";
import { requestPasswordReset } from "@/lib/actions/password-reset";
import { PASSWORD_INPUT } from "@/components/auth/new-password-fields";
import { runAction } from "@/lib/run-action";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    const result = await runAction(() => requestPasswordReset(email), "Couldn't send the link. Check your connection and try again.");
    setSending(false);
    if (result.ok) setSent(true);
    else setError(result.message);
  }

  if (sent) {
    return (
      <div className="grid gap-5">
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300">
          If an account exists for <strong>{email}</strong>, a reset link is on its way. The link expires in 1 hour.
        </p>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          No email? Check your spam folder, or ask your HR administrator to reset your password.
        </p>
        <Link href="/login" className="flex h-11 items-center justify-center rounded-xl bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
      <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
        Work email
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={PASSWORD_INPUT} />
      </label>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">{error}</p>}
      <button
        type="submit"
        disabled={sending || email.trim().length === 0}
        className="h-11 rounded-xl bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {sending ? "Sending…" : "Send reset link"}
      </button>
      <Link href="/login" className="text-center text-sm font-medium text-primary-600 hover:underline">
        Back to sign in
      </Link>
    </form>
  );
}
