import Link from "next/link";

const PROMISES = [
  { title: "If it's on our website, it's in the product", desc: "Anything still being built is marked “coming soon”, and our roadmap says what's next." },
  { title: "No made-up numbers", desc: "No invented customer counts, ratings or testimonials. When we share numbers, they'll be real." },
  { title: "Privacy rules enforced on our servers", desc: "Employees see their own records, managers their own team, HR their own company — checked on every request." },
];

const COMPARE = [
  { topic: "Leave balances", before: "Updated by hand and often out of date", after: "Worked out for you, skipping weekends and your company's holidays" },
  { topic: "Approvals", before: "Chased over email and chat", after: "Sent straight to the employee's manager, with HR able to step in" },
  { topic: "Attendance", before: "Self-reported sheets at month end", after: "Clock in and out in the browser, with an optional location check" },
  { topic: "Payroll", before: "Formulas that break when someone joins mid-month", after: "Monthly pay from annual CTC with PF, prorated for joiners, leavers and unpaid leave" },
  { topic: "Privacy", before: "Anyone with the file sees everyone's salary", after: "Each person sees only what their role allows" },
  { topic: "History", before: "No record of who changed what", after: "An audit log of key changes your admins can review" },
];

export function LandingWhy() {
  return (
    <>
      {/* Honesty strip */}
      <section className="border-y border-white/5 bg-slate-900/50 py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="grid gap-6 md:grid-cols-3">
            {PROMISES.map((p) => (
              <div key={p.title} className="flex gap-4">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">✓</div>
                <div>
                  <h3 className="font-semibold text-white">{p.title}</h3>
                  <p className="mt-1 text-sm text-slate-400 leading-relaxed">{p.desc}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-8 text-center text-sm text-slate-500">
            Read our full honesty promise on the{" "}
            <Link href="/about" className="text-primary-400 hover:underline">About page</Link>.
          </p>
        </div>
      </section>

      {/* Spreadsheets vs Monja */}
      <section className="py-24">
        <div className="mx-auto max-w-5xl px-6">
          <div className="text-center mb-12">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">Still on spreadsheets?</p>
            <h2 className="text-4xl font-bold text-white">What changes when you move to Monja</h2>
          </div>
          <div className="overflow-hidden rounded-2xl border border-white/10">
            <div className="hidden grid-cols-[160px_1fr_1fr] bg-slate-900 px-6 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500 sm:grid">
              <span />
              <span>Spreadsheets &amp; email</span>
              <span className="text-primary-400">Monja</span>
            </div>
            {COMPARE.map((row) => (
              <div key={row.topic} className="grid gap-2 border-t border-white/5 px-6 py-4 text-sm sm:grid-cols-[160px_1fr_1fr] sm:gap-6">
                <span className="font-semibold text-white">{row.topic}</span>
                <span className="text-slate-500">{row.before}</span>
                <span className="flex gap-2 text-slate-300"><span className="text-emerald-400">✓</span>{row.after}</span>
              </div>
            ))}
          </div>
          <p className="mt-4 text-center text-xs text-slate-500">Payroll is included from the Pro plan.</p>
        </div>
      </section>
    </>
  );
}
