"use client";

import { useState } from "react";
import Link from "next/link";
import { changePassword } from "@/lib/actions/account";
import { NewPasswordFields, PASSWORD_INPUT, isAcceptablePassword } from "@/components/auth/new-password-fields";
import { runAction } from "@/lib/run-action";

export function ForcedChangeForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = current.length > 0 && isAcceptablePassword(next, confirm) && !saving;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    const result = await runAction(() => changePassword({ currentPassword: current, newPassword: next }));
    if (!result.ok) {
      setSaving(false);
      setError(result.message);
      return;
    }
    // Full navigation so the proxy reads the updated session cookie.
    window.location.assign("/dashboard");
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
      <label className="grid gap-1.5 text-sm font-medium text-dark dark:text-white">
        Temporary password
        <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={PASSWORD_INPUT} />
      </label>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Your HR admin gave you this password. If you don&apos;t have it, for example because you signed in with Google,{" "}
        <Link href="/forgot-password" className="font-medium text-primary-600 hover:underline dark:text-primary-400">use Forgot password</Link>{" "}
        and we&apos;ll email you a link to choose a new one.
      </p>
      <NewPasswordFields next={next} confirm={confirm} onNextChange={setNext} onConfirmChange={setConfirm} />
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">{error}</p>}
      <button
        type="submit"
        disabled={!canSubmit}
        className="h-11 rounded-xl bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {saving ? "Saving…" : "Save and continue"}
      </button>
      {/* Logout must be a full document navigation (see api/auth/logout), so not next/link. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/api/auth/logout" className="text-center text-sm font-medium text-slate-500 hover:underline">
        Sign out
      </a>
    </form>
  );
}
