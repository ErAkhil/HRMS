export const inputClass =
  "h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-900 outline-none transition-all focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/20 dark:border-slate-700 dark:bg-slate-800/50 dark:text-white dark:placeholder-slate-500 dark:focus:border-primary-500 dark:focus:bg-slate-800";

export function FormError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-center gap-3 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-600 dark:bg-rose-500/10 dark:border-rose-500/20 dark:text-rose-400">
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none">
        <path d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {message}
    </div>
  );
}

export function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

export function SubmitButton({ pending, label, pendingLabel, disabled }: { pending: boolean; label: string; pendingLabel: string; disabled?: boolean }) {
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="h-11 w-full rounded-xl bg-primary-600 text-sm font-semibold text-white shadow-sm hover:bg-primary-700 transition-colors disabled:opacity-60"
    >
      {pending ? (
        <span className="flex items-center justify-center gap-2">
          <Spinner />
          {pendingLabel}
        </span>
      ) : label}
    </button>
  );
}

/** Mirrors the API's strength rule so people see what's missing before they submit. */
export const PASSWORD_RULES: { label: string; test: (value: string) => boolean }[] = [
  { label: "8+ characters", test: (v) => v.length >= 8 },
  { label: "Upper and lower case", test: (v) => /[A-Z]/.test(v) && /[a-z]/.test(v) },
  { label: "A number", test: (v) => /\d/.test(v) },
  { label: "A symbol", test: (v) => /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(v) },
];

export function PasswordChecklist({ value }: { value: string }) {
  return (
    <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(value);
        return (
          <li key={rule.label} className={`flex items-center gap-1.5 text-xs ${met ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"}`}>
            <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              {met
                ? <path d="M5 13l4 4L19 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                : <circle cx="12" cy="12" r="4" fill="currentColor" />}
            </svg>
            {rule.label}
          </li>
        );
      })}
    </ul>
  );
}

const STEPS = ["Your details", "Verify email"];

export function Steps({ current }: { current: number }) {
  return (
    <ol className="mb-6 flex items-center gap-3 text-xs font-medium" aria-label="Sign-up steps">
      {STEPS.map((label, i) => {
        const reached = i <= current;
        return (
          <li key={label} className="flex items-center gap-2" aria-current={i === current ? "step" : undefined}>
            {i > 0 && <span className="h-px w-6 bg-slate-200 dark:bg-slate-700" />}
            <span className={`flex h-6 w-6 items-center justify-center rounded-full ${reached ? "bg-primary-600 text-white" : "bg-slate-100 text-slate-500 dark:bg-slate-800"}`}>
              {i < current ? "✓" : i + 1}
            </span>
            <span className={i === current ? "text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
