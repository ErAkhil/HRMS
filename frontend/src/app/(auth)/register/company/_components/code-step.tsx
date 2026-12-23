"use client";

import { useEffect, useRef, useState } from "react";
import { FormError, Spinner, SubmitButton } from "./form-bits";

type Props = {
  email: string;
  pending: boolean;
  error: string;
  notice: string;
  resendAt: number;
  resending: boolean;
  onVerify: (code: string) => void;
  onResend: () => void;
  onBack: () => void;
};

export function CodeStep({ email, pending, error, notice, resendAt, resending, onVerify, onResend, onBack }: Props) {
  const [code, setCode] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const input = useRef<HTMLInputElement>(null);
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [wait, resendAt]);

  useEffect(() => {
    if (error) {
      setCode("");
      input.current?.focus();
    }
  }, [error]);

  function change(e: React.ChangeEvent<HTMLInputElement>) {
    const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    // A pasted or autofilled code goes straight through.
    if (digits.length === 6 && !pending) onVerify(digits);
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (code.length === 6) onVerify(code); }} className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-700 dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-sky-300">
        <svg className="mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <p>
          Enter the 6-digit code we emailed to <span className="font-semibold break-all">{email}</span>. It expires in 15 minutes.
        </p>
      </div>

      <FormError message={error} />
      {notice && !error && <p role="status" className="text-sm text-emerald-600 dark:text-emerald-400">{notice}</p>}

      <div>
        <label htmlFor="code" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Verification code</label>
        <input
          ref={input}
          id="code"
          name="code"
          value={code}
          onChange={change}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          autoFocus
          placeholder="••••••"
          aria-describedby="code-help"
          className="h-14 w-full rounded-xl border border-slate-200 bg-slate-50 text-center font-mono text-2xl tracking-[0.6em] text-slate-900 outline-none transition-all focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/20 dark:border-slate-700 dark:bg-slate-800/50 dark:text-white dark:focus:bg-slate-800"
        />
        <p id="code-help" className="mt-1.5 text-xs text-slate-400">Can&apos;t find it? Check your spam folder.</p>
      </div>

      <SubmitButton pending={pending} disabled={code.length !== 6} label="Verify & create workspace" pendingLabel="Setting up your workspace…" />

      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={onBack} disabled={pending} className="font-medium text-slate-500 hover:text-slate-700 disabled:opacity-60 dark:text-slate-400 dark:hover:text-slate-200">
          ← Change details
        </button>
        <button
          type="button"
          onClick={onResend}
          disabled={wait > 0 || resending || pending}
          className="inline-flex items-center gap-1.5 font-semibold text-primary-600 hover:text-primary-700 disabled:cursor-not-allowed disabled:text-slate-400 dark:text-primary-400"
        >
          {resending && <Spinner />}
          {wait > 0 ? `Resend code in ${wait}s` : "Resend code"}
        </button>
      </div>
    </form>
  );
}
