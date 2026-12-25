"use client";

import { useState } from "react";
import Link from "next/link";
import { resetPassword } from "@/lib/actions/password-reset";
import { NewPasswordFields, isAcceptablePassword } from "@/components/auth/new-password-fields";
import { runAction } from "@/lib/run-action";

export function ResetPasswordForm({ token }: { token: string }) {
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isAcceptablePassword(next, confirm)) return;
    setSaving(true);
    setError(null);
    const result = await runAction(() => resetPassword({ token, newPassword: next }));
    setSaving(false);
    if (result.ok) setDone(true);
    else setError(result.message);
  }

  if (done) {
    return (
      <div className="grid gap-5">
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300">
          Your password has been reset.
        </p>
        {/* Through sign-out: a browser still holding the old session would be sent from /login back into it. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/api/auth/logout" className="flex h-11 items-center justify-center rounded-xl bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700">
          Sign in
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
      <NewPasswordFields next={next} confirm={confirm} onNextChange={setNext} onConfirmChange={setConfirm} />
      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">
          {error} <Link href="/forgot-password" className="font-semibold underline">Request a new link</Link>
        </p>
      )}
      <button
        type="submit"
        disabled={saving || !isAcceptablePassword(next, confirm)}
        className="h-11 rounded-xl bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {saving ? "Saving…" : "Reset password"}
      </button>
    </form>
  );
}
