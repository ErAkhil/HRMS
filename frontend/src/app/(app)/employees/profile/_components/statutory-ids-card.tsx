import type { EmployeeProfile } from "@/lib/actions/employees";

/** The IDs payroll needs, shown to HR; they are changed with Edit Profile. */
export function StatutoryIdsCard({ employee }: Readonly<{ employee: EmployeeProfile }>) {
  const rows = [
    ["PAN", employee.pan],
    ["UAN (PF)", employee.uan],
    ["ESI number", employee.esiNumber],
    ["Office", employee.officeLocation?.name ?? null],
  ] as const;

  return (
    <div className="rounded-xl bg-white p-5 shadow-card dark:bg-dark-2 dark:border dark:border-dark-3">
      <h2 className="mb-3 text-base font-semibold text-dark dark:text-white">Payroll and tax details</h2>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-dark-5 dark:text-dark-6">{label}</dt>
            <dd className={value ? "font-medium text-dark dark:text-white" : "text-dark-5 dark:text-dark-6"}>{value ?? "Not set"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
