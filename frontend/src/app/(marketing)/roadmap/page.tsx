import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Roadmap — Monja" };

type Item = { icon: string; title: string; desc: string };

// No dates on purpose: we'd rather move an item than miss a promise.
const STAGES: { name: string; label: string; labelColor: string; cardColor: string; items: Item[] }[] = [
  {
    name: "Now",
    label: "Being built",
    labelColor: "bg-primary-500/20 text-primary-300 border-primary-500/30",
    cardColor: "border-primary-500/40 bg-primary-500/10",
    items: [
      { icon: "✉️", title: "Verified company sign-up", desc: "Confirm your work email when you register, then try every feature free for 14 days." },
      { icon: "📨", title: "Team invitations by email", desc: "Invite employees by email so they can set their own password, instead of HR sharing a temporary one." },
      { icon: "📄", title: "CSV employee import", desc: "Bring your whole team across from a spreadsheet in one step, with a check before anything is saved." },
      { icon: "🎚️", title: "Employee limits per plan", desc: "The 10 / 100 / 500 employee limits on our pricing page, applied automatically with a clear warning before you reach them." },
    ],
  },
  {
    name: "Next",
    label: "Planned",
    labelColor: "bg-amber-500/20 text-amber-300 border-amber-500/30",
    cardColor: "border-amber-500/30 bg-amber-500/5",
    items: [
      { icon: "💳", title: "Payment invoices", desc: "Download an invoice for each plan payment. Paying online by card, UPI or netbanking already works from the Upgrade page." },
      { icon: "🗂️", title: "Document storage", desc: "Keep offer letters, contracts and ID proofs on each employee's profile." },
      { icon: "📊", title: "Custom reports", desc: "Choose the columns and filters you need and export them, beyond today's built-in reports." },
    ],
  },
  {
    name: "Later",
    label: "Exploring",
    labelColor: "bg-violet-500/20 text-violet-300 border-violet-500/30",
    cardColor: "border-violet-500/30 bg-violet-500/5",
    items: [
      { icon: "📱", title: "Mobile apps", desc: "Clock in, apply for leave and see payslips from an iOS or Android app." },
      { icon: "🧾", title: "Payroll filings", desc: "Ready-to-upload PF ECR and ESI files, TDS returns (Form 24Q) and filing reminders, on top of today's PF, ESI, professional tax and TDS." },
      { icon: "🔗", title: "Integrations", desc: "Connect Monja to the accounting and chat tools your team already uses." },
      { icon: "🤖", title: "AI help with hiring", desc: "Help screening candidates and scheduling interviews, with people making the decisions." },
    ],
  },
];

const SHIPPED = [
  "Get started checklist for new companies",
  "Manager assignment for every employee",
  "Onboarding and offboarding checklists",
  "Multi-step leave approval chains",
];

export default function RoadmapPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Hero */}
      <section className="relative pt-32 pb-16">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-0 h-[300px] w-[500px] -translate-x-1/2 rounded-full bg-violet-600/10 blur-3xl" />
        </div>
        <div className="mx-auto max-w-3xl px-6 text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-4 py-1.5 text-sm font-medium text-violet-300">
            What&rsquo;s coming next
          </div>
          <h1 className="text-5xl font-extrabold tracking-tight">Product Roadmap</h1>
          <p className="mt-4 text-lg text-slate-400">
            What we&rsquo;re building now, what comes next, and what we&rsquo;re exploring. There are no dates: we&rsquo;d rather ship it right than miss a promise.
          </p>
        </div>
      </section>

      {/* Stages */}
      <section className="pb-20">
        <div className="mx-auto max-w-6xl px-6 space-y-16">
          {STAGES.map((stage) => (
            <div key={stage.name}>
              <div className="mb-6 flex items-center gap-3">
                <h2 className="text-xl font-bold text-white">{stage.name}</h2>
                <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${stage.labelColor}`}>{stage.label}</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {stage.items.map((item) => (
                  <div key={item.title} className={`rounded-xl border p-5 transition-transform hover:-translate-y-0.5 ${stage.cardColor}`}>
                    <div className="mb-2 flex items-center gap-2.5">
                      <span className="text-xl">{item.icon}</span>
                      <h3 className="font-semibold text-white">{item.title}</h3>
                    </div>
                    <p className="text-sm text-slate-400 leading-relaxed">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Recently shipped */}
      <section className="border-t border-white/5 bg-slate-900/30 py-16">
        <div className="mx-auto max-w-6xl px-6">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-white">Recently shipped</h2>
            <Link href="/changelog" className="text-sm font-medium text-primary-400 hover:underline">Full changelog →</Link>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {SHIPPED.map((item) => (
              <li key={item} className="flex gap-3 rounded-xl border border-emerald-500/20 bg-slate-900 p-4 text-sm text-slate-300">
                <span className="text-emerald-400">✓</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Feature request CTA */}
      <section className="border-t border-white/5 py-20">
        <div className="mx-auto max-w-2xl px-6 text-center">
          <p className="text-2xl font-bold text-white mb-3">Have a feature idea?</p>
          <p className="text-slate-400 mb-6">Tell us what would make Monja more useful for your team. Every suggestion is read, and the most requested ones move up this page.</p>
          <a
            href="mailto:feedback@monja.app"
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-all"
          >
            Submit a Feature Request
          </a>
        </div>
      </section>
    </div>
  );
}
