import Link from "next/link";
import type { ReactNode } from "react";

export const cardClass = "rounded-xl bg-white p-5 shadow-card dark:bg-dark-2 dark:border dark:border-dark-3";

export const tone = {
  primary: "bg-primary-50 text-primary-600 dark:bg-primary-900/20 dark:text-primary-300",
  emerald: "bg-emerald-light text-emerald-dark dark:bg-emerald-dark/20 dark:text-emerald",
  amber: "bg-amber-light text-amber-dark dark:bg-amber-dark/20 dark:text-amber",
  rose: "bg-rose-light text-rose-dark dark:bg-rose-dark/20 dark:text-rose",
  sky: "bg-sky-50 text-sky-dark dark:bg-sky-dark/10 dark:text-sky",
  violet: "bg-violet-light text-violet-dark dark:bg-violet-dark/20 dark:text-violet",
  gray: "bg-gray-1 text-dark-5 dark:bg-dark-3/40 dark:text-dark-6",
} as const;

export type Tone = keyof typeof tone;

type Props = Readonly<{
  title: ReactNode;
  href?: string | null;
  linkLabel?: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}>;

export function HrCard({ title, href, linkLabel = "View all →", aside, className = "", children }: Props) {
  return (
    <section className={`${cardClass} ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-semibold text-dark dark:text-white">{title}</h2>
        {aside}
        {href && (
          <Link href={href} className="shrink-0 text-xs font-medium text-primary-600 hover:underline dark:text-primary-400">
            {linkLabel}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export function EmptyText({ children }: Readonly<{ children: ReactNode }>) {
  return <p className="py-4 text-sm text-dark-5 dark:text-dark-6">{children}</p>;
}

/** Date-only values ("YYYY-MM-DD" or midnight UTC) read in UTC, so they never shift a day. */
export function formatDay(value: string, withYear = false) {
  return new Date(value.length === 10 ? `${value}T00:00:00Z` : value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

export function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function titleCase(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function initials(name: string) {
  return name.split(/\s+/).map((n) => n[0] ?? "").join("").toUpperCase().slice(0, 2);
}
