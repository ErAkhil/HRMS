import Link from "next/link";
import { LandingWhy } from "./landing-why";
import { PlanCards } from "./plan-cards";

const FEATURES = [
  {
    icon: "👥",
    title: "Employee Management",
    desc: "Complete employee lifecycle from onboarding to offboarding. Profiles, departments, org charts, and more.",
    color: "from-primary-500/20 to-primary-600/10",
    border: "border-primary-500/30",
  },
  {
    icon: "💰",
    title: "Payroll & Compensation",
    desc: "Monthly pay from annual CTC with PF worked out, downloadable payslips, and expense reimbursements.",
    color: "from-emerald-500/20 to-emerald-600/10",
    border: "border-emerald-500/30",
  },
  {
    icon: "📅",
    title: "Attendance & Leave",
    desc: "Browser clock-in with work schedules, flexible leave policies, holidays, a team calendar, and manager approvals.",
    color: "from-amber-500/20 to-amber-600/10",
    border: "border-amber-500/30",
  },
  {
    icon: "🤖",
    title: "AI Assistant",
    desc: "Ask questions about your HR data in plain language. It works with your sign-in, so it only sees what you are allowed to see.",
    color: "from-violet-500/20 to-violet-600/10",
    border: "border-violet-500/30",
  },
  {
    icon: "💬",
    title: "Team Collaboration",
    desc: "Channels, direct messages, video meetings, and task management — all in one unified workspace.",
    color: "from-sky-500/20 to-sky-600/10",
    border: "border-sky-500/30",
  },
  {
    icon: "🎯",
    title: "Performance & Growth",
    desc: "Goals, performance reviews, learning courses, and certification tracking.",
    color: "from-rose-500/20 to-rose-600/10",
    border: "border-rose-500/30",
  },
];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Hero */}
      <section className="relative overflow-hidden pt-32 pb-20">
        {/* Background glow */}
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-0 h-[600px] w-[800px] -translate-x-1/2 rounded-full bg-primary-600/10 blur-3xl" />
          <div className="absolute right-0 top-1/4 h-[400px] w-[400px] rounded-full bg-violet-600/10 blur-3xl" />
        </div>

        <div className="mx-auto max-w-7xl px-6 text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary-500/30 bg-primary-500/10 px-4 py-1.5 text-sm font-medium text-primary-300">
            <span className="h-1.5 w-1.5 rounded-full bg-primary-400 animate-pulse" />
            AI-Powered HRMS Platform — Now in India
          </div>

          <h1 className="mx-auto max-w-4xl text-5xl font-extrabold leading-tight tracking-tight sm:text-6xl lg:text-7xl">
            The Modern Workplace{" "}
            <span className="bg-gradient-to-r from-primary-400 via-violet-400 to-primary-400 bg-clip-text text-transparent">
              Your Team Deserves
            </span>
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-400 leading-relaxed">
            Monja brings together HR management, payroll, collaboration, and AI-powered insights in one platform — so your people can focus on what matters most.
          </p>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/register/company"
              className="rounded-xl bg-primary-600 px-8 py-3.5 text-sm font-semibold text-white shadow-lg shadow-primary-500/30 hover:bg-primary-700 transition-all hover:shadow-primary-500/40 hover:-translate-y-0.5"
            >
              Start Free — No Credit Card
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-white/20 bg-white/5 px-8 py-3.5 text-sm font-semibold text-white hover:bg-white/10 transition-all"
            >
              Sign In →
            </Link>
          </div>

          <p className="mt-4 text-xs text-slate-500">
            Free forever on Basic · No setup fees · Cancel anytime
          </p>

          {/* Mock dashboard preview */}
          <div className="relative mx-auto mt-16 max-w-5xl">
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900 shadow-2xl shadow-black/50">
              {/* Browser bar */}
              <div className="flex items-center gap-2 border-b border-white/10 bg-slate-800/50 px-4 py-3">
                <span className="h-3 w-3 rounded-full bg-rose-500/60" />
                <span className="h-3 w-3 rounded-full bg-amber-500/60" />
                <span className="h-3 w-3 rounded-full bg-emerald-500/60" />
                <div className="ml-4 flex-1 rounded bg-slate-700/50 px-3 py-1 text-xs text-slate-500">app.Monja.com/dashboard</div>
              </div>
              {/* Dashboard preview */}
              <div className="p-6">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <div className="h-6 w-48 rounded-md bg-slate-700/60" />
                    <div className="mt-1.5 h-3.5 w-32 rounded bg-slate-700/40" />
                  </div>
                  <div className="h-9 w-28 rounded-lg bg-primary-600/40" />
                </div>
                <div className="grid grid-cols-3 gap-4 mb-4">
                  {["bg-primary-600/20", "bg-emerald-600/20", "bg-amber-600/20"].map((c, i) => (
                    <div key={i} className={`rounded-xl ${c} border border-white/5 p-4`}>
                      <div className="h-3 w-20 rounded bg-white/10 mb-2" />
                      <div className="h-8 w-12 rounded bg-white/20 mb-1" />
                      <div className="h-2.5 w-16 rounded bg-white/10" />
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-12 gap-4">
                  <div className="col-span-3 rounded-xl border border-white/5 bg-slate-800/40 p-4">
                    {[1,2,3,4].map((i) => <div key={i} className="mb-3 flex items-center gap-2"><div className="h-6 w-6 rounded-full bg-slate-600" /><div className="h-3 flex-1 rounded bg-slate-600/60" /></div>)}
                  </div>
                  <div className="col-span-5 rounded-xl border border-white/5 bg-slate-800/40 p-4">
                    <div className="h-3 w-24 rounded bg-slate-600 mb-3" />
                    {[1,2,3].map((i) => <div key={i} className="mb-2.5 flex items-center gap-3"><div className="h-8 w-8 rounded-full bg-slate-600" /><div className="flex-1"><div className="h-2.5 w-3/4 rounded bg-slate-600/60 mb-1" /><div className="h-2 w-1/2 rounded bg-slate-600/40" /></div></div>)}
                  </div>
                  <div className="col-span-4 rounded-xl border border-white/5 bg-slate-800/40 p-4">
                    <div className="h-3 w-20 rounded bg-slate-600 mb-3" />
                    <div className="grid grid-cols-7 gap-0.5">
                      {Array.from({ length: 35 }).map((_, i) => (
                        <div key={i} className={`aspect-square rounded-sm ${i % 7 === 0 || i % 7 === 6 ? 'bg-slate-700/30' : Math.random() > 0.6 ? 'bg-primary-500/40' : 'bg-slate-700/50'}`} />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            {/* Glow under screenshot */}
            <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-slate-950 to-transparent" />
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-24">
        <div className="mx-auto max-w-7xl px-6">
          <div className="text-center mb-16">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">Everything in one place</p>
            <h2 className="text-4xl font-bold text-white">All the tools your HR team needs</h2>
            <p className="mt-4 text-slate-400 max-w-2xl mx-auto">
              From hiring to exit, Monja covers the whole employee journey. Start with the basics for free and unlock more as you grow.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className={`group rounded-2xl border ${f.border} bg-gradient-to-br ${f.color} p-6 transition-transform hover:-translate-y-1`}>
                <div className="mb-4 text-3xl">{f.icon}</div>
                <h3 className="mb-2 text-lg font-semibold text-white">{f.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <LandingWhy />

      {/* How it works */}
      <section className="py-24 bg-slate-900/30">
        <div className="mx-auto max-w-7xl px-6">
          <div className="text-center mb-16">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">Get started in minutes</p>
            <h2 className="text-4xl font-bold text-white">Up and running in 3 steps</h2>
          </div>
          <div className="grid gap-8 md:grid-cols-3">
            {[
              { step: "01", title: "Register your company", desc: "Create your organization account with your company name and admin email — takes under 2 minutes." },
              { step: "02", title: "Add your team", desc: "Add employees, departments and managers. Each person gets their own login, and a Get started checklist shows what is left. Bring everyone in at once with a CSV import." },
              { step: "03", title: "Run everyday HR", desc: "Track attendance and leave from day one, then add payroll, reviews, hiring and the AI assistant as you grow." },
            ].map((s) => (
              <div key={s.step} className="relative pl-16">
                <div className="absolute left-0 top-0 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-600/20 border border-primary-500/30">
                  <span className="text-sm font-bold text-primary-400">{s.step}</span>
                </div>
                <h3 className="mb-2 text-lg font-semibold text-white">{s.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="py-24">
        <div className="mx-auto max-w-7xl px-6">
          <div className="text-center mb-16">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">Simple, transparent pricing</p>
            <h2 className="text-4xl font-bold text-white">Plans for every stage</h2>
            <p className="mt-4 text-slate-400">Start free. Upgrade as you grow. No hidden fees.</p>
          </div>

          <PlanCards />
          <p className="mt-6 text-center text-sm text-slate-500">
            Compare every plan on the <Link href="/pricing" className="text-primary-400 hover:underline">pricing page</Link>.
          </p>
        </div>
      </section>

      {/* CTA Banner */}
      <section className="py-24 bg-gradient-to-r from-primary-900/50 via-violet-900/30 to-primary-900/50 border-y border-white/5">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h2 className="text-4xl font-bold text-white mb-4">
            Ready to transform how you manage your people?
          </h2>
          <p className="text-slate-400 mb-8 text-lg">
            Bring your people, leave, payroll and performance into one place.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link href="/register/company" className="rounded-xl bg-primary-600 px-8 py-3.5 text-sm font-semibold text-white shadow-lg hover:bg-primary-700 transition-all hover:-translate-y-0.5">
              Register Your Company →
            </Link>
            <Link href="/register/user" className="rounded-xl border border-white/20 px-8 py-3.5 text-sm font-semibold text-white hover:bg-white/10 transition-all">
              Join as Employee
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
