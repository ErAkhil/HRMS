"use client";

const RULES: { label: string; test: (pw: string) => boolean }[] = [
  { label: "At least 8 characters", test: (pw) => pw.length >= 8 },
  { label: "Upper and lower case letters", test: (pw) => /[A-Z]/.test(pw) && /[a-z]/.test(pw) },
  { label: "At least one number", test: (pw) => /\d/.test(pw) },
  { label: "At least one special character", test: (pw) => /[^A-Za-z0-9]/.test(pw) },
];

export const PASSWORD_INPUT =
  "h-11 w-full rounded-lg border border-stroke bg-transparent px-4 text-sm text-dark outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 dark:border-dark-3 dark:text-white";

export function isAcceptablePassword(next: string, confirm: string) {
  return RULES.every((r) => r.test(next)) && next === confirm;
}

type Props = {
  next: string;
  confirm: string;
  onNextChange: (value: string) => void;
  onConfirmChange: (value: string) => void;
};

export function NewPasswordFields({ next, confirm, onNextChange, onConfirmChange }: Props) {
  const mismatch = confirm.length > 0 && confirm !== next;
  return (
    <>
      <label className="grid gap-1.5 text-sm font-medium text-dark dark:text-white">
        New password
        <input type="password" autoComplete="new-password" value={next} onChange={(e) => onNextChange(e.target.value)} maxLength={72} className={PASSWORD_INPUT} />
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
        <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => onConfirmChange(e.target.value)} maxLength={72} className={PASSWORD_INPUT} />
      </label>
      {mismatch && <p className="text-xs text-rose-600">Passwords don&apos;t match</p>}
    </>
  );
}
