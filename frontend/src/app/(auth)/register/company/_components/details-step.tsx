"use client";

import { useState } from "react";
import { FormError, inputClass, PASSWORD_RULES, PasswordChecklist, SubmitButton } from "./form-bits";

export type SignupDetails = { companyName: string; firstName: string; lastName: string; email: string; password: string; timezone?: string };

type Props = {
  value: SignupDetails;
  onChange: (value: SignupDetails) => void;
  onSubmit: () => void;
  pending: boolean;
  error: string;
};

function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
      {children} <span className="text-rose-500">*</span>
    </label>
  );
}

export function DetailsStep({ value, onChange, onSubmit, pending, error }: Props) {
  const [showPassword, setShowPassword] = useState(false);
  const set = (key: keyof SignupDetails) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [key]: e.target.value });
  const strong = PASSWORD_RULES.every((rule) => rule.test(value.password));

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onSubmit(); }}
      className="space-y-4"
    >
      <FormError message={error} />

      <div>
        <Label htmlFor="companyName">Company name</Label>
        <input id="companyName" type="text" name="companyName" placeholder="Acme Technologies" required minLength={2} maxLength={100}
          autoComplete="organization" value={value.companyName} onChange={set("companyName")} className={inputClass} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="firstName">First name</Label>
          <input id="firstName" type="text" name="firstName" placeholder="Aarav" required maxLength={50}
            autoComplete="given-name" value={value.firstName} onChange={set("firstName")} className={inputClass} />
        </div>
        <div>
          <Label htmlFor="lastName">Last name</Label>
          <input id="lastName" type="text" name="lastName" placeholder="Sharma" required maxLength={50}
            autoComplete="family-name" value={value.lastName} onChange={set("lastName")} className={inputClass} />
        </div>
      </div>

      <div>
        <Label htmlFor="email">Work email</Label>
        <input id="email" type="email" name="email" placeholder="you@company.com" required autoComplete="email"
          value={value.email} onChange={set("email")} className={inputClass} />
        <p className="mt-1 text-xs text-slate-400">We&apos;ll email a 6-digit code to confirm it&apos;s yours.</p>
      </div>

      <div>
        <Label htmlFor="password">Password</Label>
        <div className="relative">
          <input id="password" type={showPassword ? "text" : "password"} name="password" placeholder="Create a strong password" required
            minLength={8} maxLength={128} autoComplete="new-password" value={value.password} onChange={set("password")} className={`${inputClass} pr-11`} />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
          >
            {showPassword ? (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 4.411m0 0L21 21" />
              </svg>
            ) : (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            )}
          </button>
        </div>
        <PasswordChecklist value={value.password} />
      </div>

      {value.timezone && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Time zone: <span className="font-medium text-slate-700 dark:text-slate-300">{value.timezone}</span> (from your browser; change it later in settings)
        </p>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        By registering, you agree to our{" "}
        <a href="/terms" target="_blank" rel="noopener" className="text-primary-600 hover:underline">Terms of Service</a>
        {" "}and{" "}
        <a href="/privacy" target="_blank" rel="noopener" className="text-primary-600 hover:underline">Privacy Policy</a>.
      </p>

      <SubmitButton pending={pending} disabled={!strong} label="Continue" pendingLabel="Sending code…" />
    </form>
  );
}
