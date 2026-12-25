"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { changePassword, signOutOtherDevices } from "@/lib/actions/account";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { NewPasswordFields, PASSWORD_INPUT, isAcceptablePassword } from "@/components/auth/new-password-fields";
import { runAction } from "@/lib/run-action";

export function ChangePasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const { toast, setToast } = useToast();
  const { update } = useSession();

  const canSubmit = current.length > 0 && isAcceptablePassword(next, confirm) && !saving;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    const result = await runAction(() => changePassword({ currentPassword: current, newPassword: next }));
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setCurrent("");
    setNext("");
    setConfirm("");
    // The live connection still uses the token that was just revoked.
    await update();
    setToast("Password updated. Other devices have been signed out.");
  }

  async function handleSignOutOthers() {
    setSigningOut(true);
    const result = await runAction(() => signOutOtherDevices());
    setSigningOut(false);
    if (result.ok) await update();
    setToast(result.ok ? "Signed out of all other devices" : result.message);
  }

  return (
    <section className="mt-6 rounded-[10px] bg-white p-6 shadow-1 dark:bg-gray-dark dark:shadow-card">
      <h4 className="font-semibold text-dark dark:text-white">Security</h4>
      <p className="mt-1 text-sm text-muted">Change the password you use to sign in.</p>

      <form onSubmit={handleSubmit} className="mt-5 grid max-w-[480px] gap-4" noValidate>
        <label className="grid gap-1.5 text-sm font-medium text-dark dark:text-white">
          Current password
          <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={PASSWORD_INPUT} />
        </label>
        <NewPasswordFields next={next} confirm={confirm} onNextChange={setNext} onConfirmChange={setConfirm} />
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">{error}</p>}
        <button
          type="submit"
          disabled={!canSubmit}
          className="h-11 w-fit rounded-lg bg-primary-600 px-6 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "Updating…" : "Update password"}
        </button>
      </form>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-stroke pt-5 dark:border-dark-3">
        <div>
          <p className="text-sm font-medium text-dark dark:text-white">Active sessions</p>
          <p className="text-sm text-muted">Signed in on a shared or lost device? Sign out everywhere except here.</p>
        </div>
        <button
          type="button"
          onClick={handleSignOutOthers}
          disabled={signingOut}
          className="h-10 rounded-lg border border-stroke px-4 text-sm font-medium text-dark hover:bg-gray-2 disabled:opacity-50 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2"
        >
          {signingOut ? "Signing out…" : "Sign out other devices"}
        </button>
      </div>
      <Toast message={toast} />
    </section>
  );
}
