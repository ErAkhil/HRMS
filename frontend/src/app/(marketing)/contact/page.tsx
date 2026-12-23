import type { Metadata } from "next";
import Link from "next/link";
import { ContactForm } from "./_components/contact-form";

export const metadata: Metadata = { title: "Contact — Monja" };

const EMAILS = [
  { label: "General questions", value: "hello@monja.app", sub: "Anything about Monja" },
  { label: "Sales & trials", value: "sales@monja.app", sub: "Plans, paid upgrades and 14-day trials" },
  { label: "Privacy & data", value: "privacy@monja.app", sub: "Export, correction or deletion requests" },
  { label: "Security", value: "security@monja.app", sub: "Report a vulnerability or incident" },
];

const HELP = [
  { icon: "🧭", title: "Choosing a plan", desc: "Tell us your team size and what you need, and we'll point you to the right plan — often the free one." },
  { icon: "🧪", title: "Trying a paid plan", desc: "Every new company gets 14 days of Pro Max automatically. Need longer to evaluate, or help choosing a plan? Write to us." },
  { icon: "🛠️", title: "Setting up your company", desc: "Stuck on departments, managers, leave policies or holidays? We'll walk you through it." },
  { icon: "🔐", title: "Your data", desc: "Ask for a copy of your data, a correction, or deletion. A data processing agreement is available on request." },
];

const NEXT = [
  { step: "1", title: "Your message reaches our team", desc: "The form goes straight to our inbox — no chatbot in between." },
  { step: "2", title: "A person reads it", desc: "We'll reply to your work email, and ask questions if we need more detail." },
  { step: "3", title: "We help or set things up", desc: "Answers, a plan change or a trial — whatever you asked for." },
];

export default function ContactPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Hero */}
      <section className="relative pt-32 pb-16">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-0 h-[300px] w-[500px] -translate-x-1/2 rounded-full bg-primary-600/10 blur-3xl" />
        </div>
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h1 className="text-5xl font-extrabold tracking-tight">Get in touch</h1>
          <p className="mt-4 text-lg text-slate-400">
            Questions about plans, a trial, setting up your company, or your data? Write to us — a real person will reply.
          </p>
        </div>
      </section>

      <section className="pb-20">
        <div className="mx-auto max-w-5xl px-6">
          <div className="grid gap-12 lg:grid-cols-5">
            <div className="lg:col-span-2 space-y-6">
              {EMAILS.map((item) => (
                <div key={item.label} className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-500/10 border border-primary-500/30 text-primary-400">
                    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-0.5">{item.label}</p>
                    <a href={`mailto:${item.value}`} className="font-medium text-white hover:text-primary-300">{item.value}</a>
                    <p className="text-sm text-slate-500">{item.sub}</p>
                  </div>
                </div>
              ))}
              <div className="rounded-xl border border-white/10 bg-slate-900 p-5 text-sm text-slate-400 leading-relaxed">
                <p className="font-semibold text-white mb-1">Already using Monja?</p>
                Employees who can&rsquo;t sign in should contact their company&rsquo;s HR admin, who can reset their password. You can also use{" "}
                <Link href="/forgot-password" className="text-primary-400 hover:underline">Forgot password</Link>.
              </div>
            </div>

            <div className="lg:col-span-3">
              <ContactForm />
            </div>
          </div>
        </div>
      </section>

      {/* How we can help */}
      <section className="py-20 border-t border-white/5 bg-slate-900/30">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-3xl font-bold text-white text-center mb-12">What we can help with</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {HELP.map((h) => (
              <div key={h.title} className="rounded-2xl border border-white/10 bg-slate-900 p-6">
                <div className="mb-3 text-3xl">{h.icon}</div>
                <h3 className="mb-2 font-semibold text-white">{h.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{h.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* What happens next */}
      <section className="py-20 border-t border-white/5">
        <div className="mx-auto max-w-5xl px-6">
          <h2 className="text-3xl font-bold text-white text-center mb-12">What happens after you write</h2>
          <div className="grid gap-8 md:grid-cols-3">
            {NEXT.map((s) => (
              <div key={s.step} className="relative pl-16">
                <div className="absolute left-0 top-0 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-600/20 border border-primary-500/30">
                  <span className="text-sm font-bold text-primary-400">{s.step}</span>
                </div>
                <h3 className="mb-2 font-semibold text-white">{s.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
