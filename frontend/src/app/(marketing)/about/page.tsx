import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "About — Monja" };

const PROMISES = [
  {
    title: "If it's on our website, it's in the product",
    desc: "We only describe features you can use today. Anything still being built is clearly marked “coming soon”.",
  },
  {
    title: "No made-up numbers",
    desc: "You won't find invented customer counts, ratings or testimonials here. When we share numbers, they'll be real.",
  },
  {
    title: "Plans you can read in a minute",
    desc: "Every plan, its limits and what it includes are on our pricing page. Start on the free Basic plan and upgrade when you need more.",
  },
];

const DIFFERENT = [
  {
    icon: "🧩",
    title: "One platform, not five tools",
    desc: "Leave, attendance, payroll, performance, hiring, onboarding and offboarding — plus team chat, meetings and calls — in one place, with one login.",
  },
  {
    icon: "🔒",
    title: "Privacy by role, enforced on our servers",
    desc: "Employees see their own records, managers see their own team, HR sees their own company. These rules are checked on every request, not just hidden in the app.",
  },
  {
    icon: "✅",
    title: "Approvals that find the right person",
    desc: "Leave requests and expense claims go straight to the employee's manager, and HR admins can approve any request in their company.",
  },
  {
    icon: "🤖",
    title: "An AI assistant that respects permissions",
    desc: "On Pro Max, ask questions about your HR data in plain language. It works with your own sign-in, so it only sees what you're allowed to see.",
  },
  {
    icon: "🇮🇳",
    title: "Made for companies in India",
    desc: "Salaries in rupees as annual CTC, monthly pay with PF worked out for you, your company's own time zone, and annual, sick and casual leave out of the box.",
  },
  {
    icon: "📈",
    title: "Ready to grow with you",
    desc: "Lists stay fast with thousands of employees, and Monja is built to run on several servers as your company grows.",
  },
];

const SECURITY = [
  "Passwords are stored as secure hashes, never as plain text.",
  "Repeated sign-in attempts are slowed down to stop password guessing.",
  "You can sign out of every device at once from your account settings.",
  "Each company's data is kept separate, and every request is checked against the user's company and role.",
  "Key changes — roles, approvals, employee records — are recorded in an audit log your admins can review.",
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Hero */}
      <section className="relative overflow-hidden pt-32 pb-20">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-0 h-[400px] w-[600px] -translate-x-1/2 rounded-full bg-primary-600/10 blur-3xl" />
          <div className="absolute right-0 top-1/3 h-[300px] w-[300px] rounded-full bg-violet-600/10 blur-3xl" />
        </div>
        <div className="mx-auto max-w-4xl px-6 text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-4">About Monja</p>
          <h1 className="text-5xl font-extrabold leading-tight tracking-tight sm:text-6xl">
            HR software you can{" "}
            <span className="bg-gradient-to-r from-primary-400 to-violet-400 bg-clip-text text-transparent">
              trust with your people
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-400 leading-relaxed">
            Monja brings everyday HR work into one place for growing companies — with strict privacy rules built into every screen, and a website that only promises what the product does.
          </p>
        </div>
      </section>

      {/* Honesty promise */}
      <section className="border-t border-white/5 py-20 bg-slate-900/30">
        <div className="mx-auto max-w-6xl px-6">
          <div className="text-center mb-12">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">Our honesty promise</p>
            <h2 className="text-3xl font-bold text-white">What you see is what you get</h2>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {PROMISES.map((p) => (
              <div key={p.title} className="rounded-2xl border border-emerald-500/20 bg-slate-900 p-6">
                <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">✓</div>
                <h3 className="mb-2 font-semibold text-white">{p.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{p.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* What makes Monja different */}
      <section className="py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="text-center mb-12">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">Why teams choose Monja</p>
            <h2 className="text-3xl font-bold text-white">What makes us different</h2>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {DIFFERENT.map((d) => (
              <div key={d.title} className="rounded-2xl border border-white/10 bg-slate-900 p-6">
                <div className="mb-3 text-3xl">{d.icon}</div>
                <h3 className="mb-2 font-semibold text-white">{d.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{d.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security */}
      <section className="py-20 bg-slate-900/30 border-t border-white/5">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">Security</p>
            <h2 className="text-3xl font-bold text-white mb-4">How we protect your data</h2>
            <p className="text-slate-400 leading-relaxed mb-6">
              HR data is some of the most sensitive information a company holds. These protections are part of Monja today, on every plan.
            </p>
            <div className="flex flex-wrap gap-3 text-sm">
              <Link href="/privacy" className="rounded-lg border border-white/20 px-4 py-2 text-white hover:bg-white/10 transition-colors">Privacy policy</Link>
              <Link href="/gdpr" className="rounded-lg border border-white/20 px-4 py-2 text-white hover:bg-white/10 transition-colors">Data protection</Link>
            </div>
          </div>
          <ul className="space-y-3">
            {SECURITY.map((s) => (
              <li key={s} className="flex gap-3 rounded-xl border border-white/10 bg-slate-900 p-4 text-sm text-slate-300">
                <span className="text-emerald-400">✓</span>
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 border-t border-white/5">
        <div className="mx-auto max-w-2xl px-6 text-center">
          <h2 className="text-3xl font-bold text-white mb-4">See it for yourself</h2>
          <p className="text-slate-400 mb-8">
            Set up your company, add a few people and try a leave request end to end. If you have questions, we&rsquo;re happy to walk you through it.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link href="/register/company" className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-6 py-3 text-sm font-semibold text-white hover:bg-primary-700 transition-all hover:-translate-y-0.5">
              Get started free →
            </Link>
            <Link href="/contact" className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-colors">
              Talk to us
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
