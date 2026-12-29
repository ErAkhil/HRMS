import type { Metadata } from "next";
import Link from "next/link";
import { PlanCards } from "../_components/plan-cards";
import { EVERY_PLAN } from "../_components/plans";

export const metadata: Metadata = { title: "Pricing — Monja" };

const FAQS = [
  {
    q: "Is the Basic plan really free?",
    a: "Yes. Basic is free for up to 10 employees, with no credit card needed. It includes the employee directory, attendance, leave, holidays, leave policies and manager approvals.",
  },
  {
    q: "Is there a free trial for paid plans?",
    a: "Yes. Every new company starts with a 14-day trial of Pro Max, our full plan, with no card needed. After the trial you choose the plan that fits.",
  },
  {
    q: "Can I switch plans later?",
    a: "Yes. An admin can pay for a higher plan online from the Upgrade page inside Monja, and it applies straight away. To move to a lower plan, email sales@monja.app and we'll switch it.",
  },
  {
    q: "What payment methods are accepted?",
    a: "An admin pays from the Upgrade page inside Monja by card, UPI or netbanking through Razorpay, for 1, 3 or 12 months at a time. You can also email sales@monja.app and we'll set up your plan.",
  },
  {
    q: "How does the employee count work?",
    a: "The limit counts active employees in your company. People who have left and been offboarded don't count.",
  },
  {
    q: "Does every employee get their own login?",
    a: "Yes. HR adds each person and shares a temporary password, which they replace with their own the first time they sign in. People can also sign in with Google using the email on their account.",
  },
  {
    q: "Who can see salaries and other private data?",
    a: "Employees see their own records, managers see their own team, and HR admins see their own company. Our servers check these rules on every request, on every plan.",
  },
  {
    q: "Is my data secure?",
    a: "Passwords are stored as secure hashes, repeated sign-in attempts are slowed down, and each company's data is kept separate. You can ask us to export or delete your data at any time.",
  },
];

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Hero */}
      <section className="relative overflow-hidden pt-32 pb-20">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-0 h-[400px] w-[600px] -translate-x-1/2 rounded-full bg-primary-600/10 blur-3xl" />
        </div>
        <div className="mx-auto max-w-4xl px-6 text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary-500/30 bg-primary-500/10 px-4 py-1.5 text-sm font-medium text-primary-300">
            Simple, transparent pricing
          </div>
          <h1 className="text-5xl font-extrabold leading-tight tracking-tight sm:text-6xl">
            Plans for every{" "}
            <span className="bg-gradient-to-r from-primary-400 to-violet-400 bg-clip-text text-transparent">
              stage of growth
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg text-slate-400">
            Start free and scale as your team grows. No hidden fees, no setup costs.
          </p>
        </div>
      </section>

      {/* Plans */}
      <section className="pb-24">
        <div className="mx-auto max-w-7xl px-6">
          <PlanCards showMissing />

          <p className="mt-6 text-center text-sm text-slate-500">
            Prices are per month and include 18% GST. Basic stays free with no time limit.
          </p>
        </div>
      </section>

      {/* Every plan */}
      <section className="py-20 border-t border-white/5">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">No matter which plan</p>
            <h2 className="text-3xl font-bold text-white mb-4">What you get on every plan</h2>
            <p className="text-slate-400 leading-relaxed">
              Paid plans add modules, not basic safety. Privacy rules, separate logins and the essentials of leave and attendance are the same for a free company of five and a paid company of five hundred.
            </p>
          </div>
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

      {/* FAQ */}
      <section className="py-24 bg-slate-900/30 border-t border-white/5">
        <div className="mx-auto max-w-3xl px-6">
          <h2 className="text-3xl font-bold text-white text-center mb-12">Frequently asked questions</h2>
          <div className="space-y-6">
            {FAQS.map((faq) => (
              <div key={faq.q} className="rounded-xl border border-white/10 bg-slate-900 p-6">
                <h3 className="text-base font-semibold text-white mb-2">{faq.q}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 border-t border-white/5">
        <div className="mx-auto max-w-2xl px-6 text-center">
          <h2 className="text-2xl font-bold text-white mb-3">Still have questions?</h2>
          <p className="text-slate-400 mb-6">Our team is happy to help you pick the right plan for your organization.</p>
          <Link href="/contact" className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-6 py-3 text-sm font-semibold text-white hover:bg-primary-700 transition-all">
            Talk to Sales
          </Link>
        </div>
      </section>
    </div>
  );
}
