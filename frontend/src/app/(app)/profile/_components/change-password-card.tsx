"use client";

import { useState } from "react";
import { changePassword } from "@/lib/actions/account";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";

const RULES: { label: string; test: (pw: string) => boolean }[] = [
  { label: "At least 8 characters", test: (pw) => pw.length >= 8 },
  { label: "Upper and lower case letters", test: (pw) => /[A-Z]/.test(pw) && /[a-z]/.test(pw) },
  { label: "At least one number", test: (pw) => /\d/.test(pw) },
  { label: "At least one special character", test: (pw) => /[^A-Za-z0-9]/.test(pw) },
];

const INPUT =
  "h-11 w-full rounded-lg border border-stroke bg-transparent px-4 text-sm text-dark outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 dark:border-dark-3 dark:text-white";

export function ChangePasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { toast, setToast } = useToast();

  const rulesMet = RULES.every((r) => r.test(next));
  const mismatch = confirm.length > 0 && confirm !== next;
  const canSubmit = current.length > 0 && rulesMet && confirm === next && !saving;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    const result = await changePassword({ currentPassword: current, newPassword: next });
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setCurrent("");
    setNext("");
    setConfirm("");
    setToast("Password updated");
  }

  return (
    <section className="mt-6 rounded-[10px] bg-white p-6 shadow-1 dark:bg-gray-dark dark:shadow-card">
      <h4 className="font-semibold text-dark dark:text-white">Security</h4>
      <p className="mt-1 text-sm text-muted">Change the password you use to sign in.</p>

      <form onSubmit={handleSubmit} className="mt-5 grid max-w-[480px] gap-4" noValidate>
        <label className="grid gap-1.5 text-sm font-medium text-dark dark:text-white">
          Current password
          <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={INPUT} />
        </label>
        <label className="grid gap-1.5 text-sm font-medium text-dark dark:text-white">
          New password
          <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} maxLength={72} className={INPUT} />
        </label>
        <ul className="grid gap-1 text-xs">
          {RULES.map((r) => (
            <li key={r.label} className={r.test(next) ? "text-emerald-600 dark:text-emerald-400" : "text-dark-5 dark:text-dark-6"}>
              {r.test(next) ? "✓" : "•"} {r.label}
            </li>
          ))}
        </ul>
        <label className="grid gap-1.5 text-sm font-medium text-dark dark:text-white">
          Confirm new password
          <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} maxLength={72} className={INPUT} />
        </label>
        {mismatch && <p className="text-xs text-rose-600">Passwords don&apos;t match</p>}
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">{error}</p>}
        <button
          type="submit"
          disabled={!canSubmit}
          className="h-11 w-fit rounded-lg bg-primary-600 px-6 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "Updating…" : "Update password"}
        </button>
      </form>
      <Toast message={toast} />
    </section>
  );
}
