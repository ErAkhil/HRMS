import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Changelog — Monja" };

type Change = { type: "new" | "improved" | "security"; text: string };

// Grouped by the month the work shipped; every entry is in the product today.
const RELEASES: { month: string; tag?: string; summary: string; changes: Change[] }[] = [
  {
    month: "December 2026",
    tag: "Latest",
    summary: "Deeper leave and attendance rules, approvals that fit real teams, and a smoother start for new companies.",
    changes: [
      { type: "new", text: "Get started checklist on the dashboard for HR admins setting up a new company" },
      { type: "new", text: "Leave policies per company, half days, work from home and company holidays" },
      { type: "new", text: "Work schedules, attendance corrections, On Duty and comp-off for working on days off" },
      { type: "new", text: "Multi-step leave approval chains and handover while a manager is away" },
      { type: "new", text: "Onboarding and offboarding checklists with reminder emails" },
      { type: "new", text: "Optional idle tracking on Pro Max, off until the company turns it on" },
      { type: "new", text: "Payroll CSV export from attendance and an activity log for admins" },
      { type: "new", text: "Plan upgrade requests from inside the app, and a working contact form" },
      { type: "improved", text: "Company time zone and work week settings, used for every day boundary" },
      { type: "improved", text: "Saved notification and privacy preferences for every user" },
      { type: "security", text: "Sign out of every device at once, password reset by email and a log of emails sent" },
      { type: "security", text: "Every page now shows real data, with access checks reviewed across the product" },
    ],
  },
  {
    month: "June 2026",
    summary: "Attendance you can trust.",
    changes: [
      { type: "new", text: "Clock in and out from the browser, with a live attendance view" },
      { type: "improved", text: "Reworked sign-in and sign-out" },
    ],
  },
  {
    month: "May 2026",
    tag: "First release",
    summary: "The first version of Monja: one place for people, leave, payroll and teamwork.",
    changes: [
      { type: "new", text: "Employees, departments, leave, payroll, performance, recruitment and learning" },
      { type: "new", text: "Team chat channels, direct messages, calls and real-time notifications" },
      { type: "new", text: "Separate companies with plan-based access and four roles" },
      { type: "improved", text: "A dedicated API server, so the web app never touches the database directly" },
    ],
  },
];

const TYPE_LABELS: Record<Change["type"], { label: string; color: string }> = {
  new: { label: "New", color: "bg-primary-500/20 text-primary-300" },
  improved: { label: "Improved", color: "bg-amber-500/20 text-amber-300" },
  security: { label: "Security", color: "bg-emerald-500/20 text-emerald-300" },
};

export default function ChangelogPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Hero */}
      <section className="relative pt-32 pb-16">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-0 h-[300px] w-[500px] -translate-x-1/2 rounded-full bg-primary-600/10 blur-3xl" />
        </div>
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h1 className="text-5xl font-extrabold tracking-tight">Changelog</h1>
          <p className="mt-4 text-lg text-slate-400">
            What we&rsquo;ve shipped, month by month. Everything listed here is in Monja today.
          </p>
        </div>
      </section>

      {/* Timeline */}
      <section className="pb-20">
        <div className="mx-auto max-w-3xl px-6">
          <div className="relative">
            <div className="absolute left-0 top-0 bottom-0 w-px bg-white/10" />
            <div className="space-y-12">
              {RELEASES.map((release) => (
                <div key={release.month} className="relative pl-8">
                  <div className="absolute -left-1.5 top-1 h-3 w-3 rounded-full border-2 border-primary-500 bg-slate-950" />

                  <div className="mb-2 flex flex-wrap items-center gap-3">
                    <span className="text-xl font-bold text-white">{release.month}</span>
                    {release.tag && (
                      <span className="rounded-full border border-primary-500/30 bg-primary-500/20 px-2.5 py-0.5 text-xs font-semibold text-primary-300">{release.tag}</span>
                    )}
                  </div>
                  <p className="mb-4 text-sm text-slate-400">{release.summary}</p>

                  <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-3">
                    {release.changes.map((c) => (
                      <div key={c.text} className="flex items-start gap-3">
                        <span className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold ${TYPE_LABELS[c.type].color}`}>
                          {TYPE_LABELS[c.type].label}
                        </span>
                        <span className="text-sm text-slate-300">{c.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* What's next */}
      <section className="py-16 border-t border-white/5 bg-slate-900/30">
        <div className="mx-auto max-w-2xl px-6 text-center">
          <h2 className="text-2xl font-bold text-white mb-3">Coming up next</h2>
          <p className="text-slate-400 mb-6">
            Team invitations by email, CSV employee import, plan seat limits and online billing are on the way.
          </p>
          <Link href="/roadmap" className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-all">
            See the roadmap →
          </Link>
        </div>
      </section>
    </div>
  );
}
