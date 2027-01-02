import type { Metadata } from "next";
import Link from "next/link";
import { EVERY_PLAN } from "../_components/plans";

export const metadata: Metadata = { title: "Features — Monja" };

type Module = { icon: string; title: string; plan: string; color: string; border: string; tag: string; features: string[] };

const MODULES: Module[] = [
  {
    icon: "👥", title: "Employee Management", plan: "Every plan",
    color: "from-primary-500/20 to-primary-600/10", border: "border-primary-500/30", tag: "text-primary-400",
    features: [
      "Employee profiles and a searchable directory",
      "Departments and reporting lines",
      "Interactive org chart",
      "Four roles: Employee, Manager, HR admin, Super admin",
      "Onboarding & offboarding checklists (Pro Max)",
      "Employee documents and HR letters (Pro)",
    ],
  },
  {
    icon: "📅", title: "Attendance & Leave", plan: "Every plan",
    color: "from-amber-500/20 to-amber-600/10", border: "border-amber-500/30", tag: "text-amber-400",
    features: [
      "Browser clock-in with an optional location check",
      "Work schedules, shifts and an attendance heatmap",
      "Leave policies, half days and work from home",
      "Company holidays and restricted holidays",
      "Team leave calendar and manager approvals",
      "Corrections, On Duty and comp-off (Pro)",
    ],
  },
  {
    icon: "💰", title: "Payroll & Expenses", plan: "Pro and up",
    color: "from-emerald-500/20 to-emerald-600/10", border: "border-emerald-500/30", tag: "text-emerald-400",
    features: [
      "Monthly payroll runs from annual CTC",
      "PF, ESI, professional tax and TDS under both tax regimes",
      "Tax-saving declarations with proof, and Form 16 Part B",
      "Filing files: PF ECR, ESI, professional tax and TDS return (Form 24Q)",
      "Prorated pay for joiners, leavers and unpaid leave",
      "Downloadable payslips for employees",
      "Expense claims and reimbursements",
      "Payroll reports and CSV export (Pro+)",
    ],
  },
  {
    icon: "🎯", title: "Performance & Learning", plan: "Pro and up",
    color: "from-rose-500/20 to-rose-600/10", border: "border-rose-500/30", tag: "text-rose-400",
    features: [
      "Goals and KPIs per employee",
      "Scheduled reviews, including 360° feedback",
      "Tasks, projects and Kanban boards",
      "Multi-step leave approval chains and handover",
      "Learning courses and certifications (Pro+)",
      "Performance analytics (Pro+)",
    ],
  },
  {
    icon: "🧲", title: "Recruitment", plan: "Pro+ and up",
    color: "from-sky-500/20 to-sky-600/10", border: "border-sky-500/30", tag: "text-sky-400",
    features: [
      "Job postings for every open role",
      "Candidate profiles",
      "A pipeline board that shows each candidate's stage",
      "Workforce, headcount and attrition reports",
    ],
  },
  {
    icon: "💬", title: "Team Collaboration", plan: "Pro Max",
    color: "from-sky-500/20 to-primary-600/10", border: "border-sky-500/30", tag: "text-sky-400",
    features: [
      "Channels for teams and projects",
      "Direct messages",
      "Voice and video calls",
      "Scheduled meetings",
    ],
  },
  {
    icon: "🤖", title: "AI Assistant", plan: "Pro Max",
    color: "from-violet-500/20 to-violet-600/10", border: "border-violet-500/30", tag: "text-violet-400",
    features: [
      "Ask questions about your HR data in plain language",
      "Works with your own sign-in and permissions",
      "Saved conversation history",
    ],
  },
  {
    icon: "🔒", title: "Security & Admin", plan: "Every plan",
    color: "from-slate-500/20 to-slate-600/10", border: "border-slate-500/30", tag: "text-slate-400",
    features: [
      "Privacy by role, checked on every request",
      "Audit log of key changes",
      "Sign out of every device at once",
      "Google sign-in",
      "Email log of messages sent by Monja",
    ],
  },
];

const INDIA = [
  { title: "Salaries as annual CTC", desc: "Enter the yearly figure your offer letters use; Monja works out monthly pay, PF, ESI and TDS." },
  { title: "Your time zone, your work week", desc: "Attendance cut-offs, leave day counts and reminders follow your company's own settings." },
  { title: "Leave types Indian teams use", desc: "Annual, sick and casual leave, work from home, restricted holidays and comp-off out of the box." },
  { title: "Holidays that count", desc: "Leave requests skip your weekends and company holidays, so balances stay right." },
];

export default function FeaturesPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Hero */}
      <section className="relative overflow-hidden pt-32 pb-20">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-0 h-[500px] w-[700px] -translate-x-1/2 rounded-full bg-primary-600/10 blur-3xl" />
        </div>
        <div className="mx-auto max-w-7xl px-6 text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary-500/30 bg-primary-500/10 px-4 py-1.5 text-sm font-medium text-primary-300">
            <span className="h-1.5 w-1.5 rounded-full bg-primary-400 animate-pulse" />
            Everything your HR team needs
          </div>
          <h1 className="mx-auto max-w-3xl text-5xl font-extrabold leading-tight tracking-tight sm:text-6xl">
            Powerful features,{" "}
            <span className="bg-gradient-to-r from-primary-400 to-violet-400 bg-clip-text text-transparent">
              built for real teams
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-400 leading-relaxed">
            Every feature below works in Monja today, and each card shows the plan it comes with. Anything still being built is marked “coming soon”.
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <Link href="/register/company" className="rounded-xl bg-primary-600 px-8 py-3.5 text-sm font-semibold text-white shadow-lg shadow-primary-500/30 hover:bg-primary-700 transition-all hover:-translate-y-0.5">
              Start Free — No Credit Card
            </Link>
            <Link href="/pricing" className="rounded-xl border border-white/20 bg-white/5 px-8 py-3.5 text-sm font-semibold text-white hover:bg-white/10 transition-all">
              View Pricing
            </Link>
          </div>
        </div>
      </section>

      {/* Feature modules */}
      <section className="py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {MODULES.map((m) => (
              <div key={m.title} className={`rounded-2xl border ${m.border} bg-gradient-to-br ${m.color} p-6 hover:-translate-y-1 transition-transform`}>
                <div className="mb-3 flex items-start justify-between gap-2">
                  <span className="text-3xl">{m.icon}</span>
                  <span className="rounded-full border border-white/10 bg-slate-950/40 px-2.5 py-0.5 text-xs font-medium text-slate-300">{m.plan}</span>
                </div>
                <h3 className="mb-4 text-base font-semibold text-white">{m.title}</h3>
                <ul className="space-y-2">
                  {m.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-slate-400">
                      <svg className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${m.tag}`} viewBox="0 0 24 24" fill="none">
                        <path d="M5 13l4 4L19 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Made for India */}
      <section className="py-20 bg-slate-900/30 border-t border-white/5">
        <div className="mx-auto max-w-6xl px-6">
          <div className="text-center mb-12">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">Made for companies in India</p>
            <h2 className="text-3xl font-bold text-white">Works the way your HR team already does</h2>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {INDIA.map((item) => (
              <div key={item.title} className="rounded-2xl border border-white/10 bg-slate-900 p-6">
                <h3 className="mb-2 font-semibold text-white">{item.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Every plan */}
      <section className="py-20 border-t border-white/5">
        <div className="mx-auto max-w-4xl px-6">
          <h2 className="text-3xl font-bold text-white text-center mb-10">Included on every plan, even Basic</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {EVERY_PLAN.map((item) => (
              <li key={item} className="flex gap-3 rounded-xl border border-white/10 bg-slate-900 p-4 text-sm text-slate-300">
                <span className="text-emerald-400">✓</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 bg-gradient-to-r from-primary-900/50 via-violet-900/30 to-primary-900/50 border-y border-white/5">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h2 className="text-3xl font-bold text-white mb-4">Ready to see it in action?</h2>
          <p className="text-slate-400 mb-8">Register your company and start free on the Basic plan. See what&rsquo;s coming next on our <Link href="/roadmap" className="text-primary-400 hover:underline">roadmap</Link>.</p>
          <Link href="/register/company" className="rounded-xl bg-primary-600 px-8 py-3.5 text-sm font-semibold text-white shadow-lg hover:bg-primary-700 transition-all hover:-translate-y-0.5">
            Get Started Free →
          </Link>
        </div>
      </section>
    </div>
  );
}
