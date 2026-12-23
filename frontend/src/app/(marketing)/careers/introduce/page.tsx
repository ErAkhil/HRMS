import type { Metadata } from "next";
import Link from "next/link";
import { IntroduceForm } from "./_components/introduce-form";

export const metadata: Metadata = {
  title: "Introduce yourself — Careers at Monja",
  description: "No open roles right now — tell us about yourself and we'll reach out when a role that fits you opens.",
};

const NEXT_STEPS = [
  { title: "We confirm by email", desc: "You'll get a short thank-you note at the address you give us, so you know it arrived." },
  { title: "A person reads it", desc: "Every introduction is read by someone on the team — not filtered by keywords." },
  { title: "We keep it on file", desc: "When a role that fits your skills opens, you'll be among the first we contact." },
];

const PROMISES = [
  "We only use your details to contact you about roles at Monja.",
  "We never share or sell them.",
  "Want them removed later? Just ask us through the contact page.",
];

export default function IntroducePage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <section className="relative overflow-hidden pt-32 pb-24">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-0 h-[400px] w-[600px] -translate-x-1/2 rounded-full bg-primary-600/10 blur-3xl" />
        </div>
        <div className="mx-auto max-w-6xl px-6">
          <Link href="/careers" className="text-sm text-slate-400 hover:text-white transition-colors">← Back to careers</Link>
          <div className="mt-6 grid gap-12 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">Introduce yourself</p>
              <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
                Tell us who you are,{" "}
                <span className="bg-gradient-to-r from-primary-400 to-violet-400 bg-clip-text text-transparent">we&rsquo;ll remember</span>
              </h1>
              <p className="mt-5 text-slate-400 leading-relaxed">
                We don&rsquo;t have open roles right now, but our team is growing step by step. Engineers, designers, HR and people folks,
                managers, sales and support — whatever you do, if Monja&rsquo;s mission speaks to you, we&rsquo;d love to hear from you.
              </p>

              <div className="mt-10 space-y-5">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">What happens next</h2>
                {NEXT_STEPS.map((s, i) => (
                  <div key={s.title} className="flex gap-4">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-500/15 text-sm font-bold text-primary-300">{i + 1}</div>
                    <div>
                      <h3 className="font-semibold text-white">{s.title}</h3>
                      <p className="text-sm text-slate-400 leading-relaxed">{s.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-10 rounded-2xl border border-white/10 bg-slate-900/60 p-6">
                <h2 className="mb-3 font-semibold text-white">Your privacy</h2>
                <ul className="space-y-2">
                  {PROMISES.map((p) => (
                    <li key={p} className="flex gap-2 text-sm text-slate-400">
                      <span className="text-emerald-400">✓</span>
                      {p}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-slate-500">
                  Read our <Link href="/privacy" className="text-primary-400 hover:text-primary-300">privacy policy</Link>.
                </p>
              </div>
            </div>

            <div className="lg:col-span-3">
              <IntroduceForm />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
