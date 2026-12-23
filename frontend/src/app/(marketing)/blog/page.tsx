import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Guides — Monja" };

type Guide = {
  id: string;
  category: string;
  color: string;
  title: string;
  intro: string;
  steps: string[];
};

const GUIDES: Guide[] = [
  {
    id: "switch-from-spreadsheets",
    category: "Getting started",
    color: "text-primary-400 bg-primary-500/10 border-primary-500/30",
    title: "Moving your HR off spreadsheets: what to prepare",
    intro: "Most of the work in switching is gathering clean data. Have this ready and setup takes an afternoon, not a month.",
    steps: [
      "A list of everyone: full name, work email, job title, department and joining date.",
      "Who reports to whom. This decides who approves leave and claims, so get it right first.",
      "Each person's annual salary (CTC), if you'll run payroll in Monja.",
      "Current leave balances for annual, sick and casual leave.",
      "This year's company holidays and your working days.",
      "One person who owns the rollout and answers questions in the first two weeks.",
    ],
  },
  {
    id: "first-day-setup",
    category: "Getting started",
    color: "text-primary-400 bg-primary-500/10 border-primary-500/30",
    title: "Setting up your company in Monja, step by step",
    intro: "The order matters: structure first, people second, policies third.",
    steps: [
      "Register your company and fill in your company profile and time zone.",
      "Create your departments.",
      "Add your managers first, then the people who report to them, and set each person's manager.",
      "Add your holidays for the year and check everyone's leave balances.",
      "Share login details with your team and ask everyone to change their password on first sign-in.",
      "Try one leave request end to end with a manager before announcing it company-wide.",
    ],
  },
  {
    id: "leave-approvals",
    category: "Leave",
    color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/30",
    title: "How leave approvals work — and how to keep them fast",
    intro: "Slow approvals are the most common complaint about any leave process. A few habits fix most of it.",
    steps: [
      "In Monja, a request goes to the employee's manager. HR admins can approve any request in the company.",
      "Balances update when a request is approved, so employees always see what they have left.",
      "Agree a response time — for example, two working days — and make it part of managers' routine.",
      "Ask managers to name a stand-in before their own leave so requests don't wait.",
      "Review pending requests weekly as HR and nudge the ones that are stuck.",
    ],
  },
  {
    id: "hybrid-attendance",
    category: "Attendance",
    color: "text-amber-400 bg-amber-500/10 border-amber-500/30",
    title: "Attendance for hybrid and remote teams: what actually works",
    intro: "Good attendance tracking is about clarity, not surveillance.",
    steps: [
      "Write down the rule: when people are expected online, and what counts as a working day.",
      "Use clock-in and clock-out in Monja, recorded in your company's own time zone.",
      "Days with no clock-in show up as absent so HR can check them. Review them before they affect pay.",
      "Let people request a correction when they forget to clock in, and have managers approve it.",
      "Look at patterns monthly, not individual days.",
    ],
  },
  {
    id: "fair-reviews",
    category: "Performance",
    color: "text-rose-400 bg-rose-500/10 border-rose-500/30",
    title: "Running a fair performance review cycle",
    intro: "Reviews feel fair when expectations were clear long before the review.",
    steps: [
      "Set goals at the start of the cycle and keep them visible to both the employee and the manager.",
      "Collect input from more than one person — peers and the employee's own self-review.",
      "Score against the goals that were agreed, not against what happened last month.",
      "In Monja, managers see their direct reports' scores and company averages, and colleagues never see each other's scores.",
      "End every review with two or three concrete goals for the next cycle.",
    ],
  },
  {
    id: "onboarding-90-days",
    category: "Onboarding",
    color: "text-sky-400 bg-sky-500/10 border-sky-500/30",
    title: "A simple first-90-days plan for new joiners",
    intro: "The first weeks shape how long people stay. Structure helps more than enthusiasm.",
    steps: [
      "Before day one: account ready, laptop ready, manager has a first-week plan.",
      "Week one: introductions, tools, and one small task they can finish.",
      "Use the onboarding checklist in Monja so nothing is forgotten, and track it to completion.",
      "Day 30: a check-in on how it's going — from both sides.",
      "Day 90: agree goals for the next quarter and make them part of the review cycle.",
    ],
  },
];

export default function BlogPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <section className="relative pt-32 pb-12">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-0 h-[300px] w-[500px] -translate-x-1/2 rounded-full bg-primary-600/10 blur-3xl" />
        </div>
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h1 className="text-5xl font-extrabold tracking-tight">Guides & playbooks</h1>
          <p className="mt-4 text-lg text-slate-400">
            Practical, short guides from the Monja team for running HR well — whether or not you use Monja.
          </p>
        </div>
      </section>

      <section className="pb-8">
        <div className="mx-auto max-w-4xl px-6">
          <nav className="flex flex-wrap justify-center gap-2" aria-label="Guides">
            {GUIDES.map((g) => (
              <a key={g.id} href={`#${g.id}`} className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-300 hover:border-white/30 hover:text-white transition-colors">
                {g.title.split(":")[0].split(" — ")[0]}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section className="py-8 pb-16">
        <div className="mx-auto max-w-4xl space-y-6 px-6">
          {GUIDES.map((g) => (
            <article key={g.id} id={g.id} className="scroll-mt-28 rounded-2xl border border-white/10 bg-slate-900 p-6 sm:p-8">
              <span className={`mb-4 inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${g.color}`}>{g.category}</span>
              <h2 className="mb-2 text-xl font-bold text-white sm:text-2xl">{g.title}</h2>
              <p className="mb-5 text-slate-400 leading-relaxed">{g.intro}</p>
              <ol className="space-y-3">
                {g.steps.map((step, i) => (
                  <li key={step} className="flex gap-3 text-sm text-slate-300 leading-relaxed">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/5 text-xs font-semibold text-primary-300">{i + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </article>
          ))}
        </div>
      </section>

      <section className="pb-24">
        <div className="mx-auto max-w-2xl px-6 text-center">
          <h2 className="text-2xl font-bold text-white mb-3">Want help setting up?</h2>
          <p className="text-slate-400 mb-6">Tell us how your company works today and we&rsquo;ll suggest the quickest way to get started.</p>
          <Link href="/contact" className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-6 py-3 text-sm font-semibold text-white hover:bg-primary-700 transition-all hover:-translate-y-0.5">
            Talk to us →
          </Link>
        </div>
      </section>
    </div>
  );
}
