import Link from "next/link";

const LINKS = [
  { href: "/payroll", label: "Overview" },
  { href: "/payroll/statutory", label: "PF, ESI & TDS" },
  { href: "/payroll/tds-returns", label: "TDS returns" },
  { href: "/payroll/declarations", label: "Tax declarations" },
  { href: "/payroll/tax-people", label: "Tax by person" },
  { href: "/payroll/settings", label: "Payroll settings" },
] as const;

/** The HR payroll pages, so each one reaches the others. */
export function PayrollHrNav({ current }: Readonly<{ current: (typeof LINKS)[number]["href"] }>) {
  return (
    <nav aria-label="Payroll pages" className="flex flex-wrap gap-2">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={l.href === current ? "page" : undefined}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
            l.href === current
              ? "bg-primary-600 text-white"
              : "border border-gray-3 text-dark-5 hover:bg-gray-2 dark:border-dark-3 dark:text-dark-6 dark:hover:bg-dark-3"
          }`}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
