"use client";

type Field = "tan" | "pan";

export function TaxNumbersSection({ tan, pan, onChange }: Readonly<{ tan: string; pan: string; onChange: (k: Field, v: string) => void }>) {
  return (
    <fieldset className="space-y-3 rounded-xl border border-gray-3 p-4 dark:border-dark-3 lg:col-span-2">
      <legend className="px-1 text-sm font-semibold text-dark dark:text-white">Company tax numbers</legend>
      <p className="text-xs text-dark-5 dark:text-dark-6">
        The TAN and the company&apos;s PAN go on every TDS return (Form 24Q). Leave a box empty to clear it.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="org-tan" className="label-field">TAN</label>
          <input id="org-tan" value={tan} maxLength={10} autoComplete="off" pattern="[A-Za-z]{4}[0-9]{5}[A-Za-z]"
            title="4 letters, 5 digits and a letter" onChange={(e) => onChange("tan", e.target.value.toUpperCase())}
            className="input-field h-9 w-full uppercase" />
        </div>
        <div>
          <label htmlFor="org-pan" className="label-field">Company PAN</label>
          <input id="org-pan" value={pan} maxLength={10} autoComplete="off" pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]"
            title="5 letters, 4 digits and a letter" onChange={(e) => onChange("pan", e.target.value.toUpperCase())}
            className="input-field h-9 w-full uppercase" />
        </div>
      </div>
    </fieldset>
  );
}
