import Link from "next/link";

export function IntroduceSuccess({ name, email }: Readonly<{ name: string; email: string }>) {
  const first = name.trim().split(/\s+/)[0] || "there";
  return (
    <div role="status" className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-10 text-center">
      <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/20">
        <svg className="h-7 w-7 text-emerald-400" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 13l4 4L19 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <h2 className="mb-3 text-2xl font-bold text-white">Thank you, {first}!</h2>
      <p className="mx-auto max-w-md text-slate-300 leading-relaxed">
        We&rsquo;ve emailed you a confirmation at <span className="font-medium text-white">{email}</span>. Your introduction is now with our
        team, and we&rsquo;ll reach out when a role that fits you opens.
      </p>
      <p className="mx-auto mt-3 max-w-md text-sm text-slate-400">
        Can&rsquo;t find the email? Check your spam folder — it comes from Monja.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link href="/about" className="rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 transition-colors">
          Learn about Monja
        </Link>
        <Link href="/careers" className="rounded-xl border border-white/20 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10 transition-colors">
          Back to careers
        </Link>
      </div>
    </div>
  );
}
