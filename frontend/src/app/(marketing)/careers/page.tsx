import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Careers — Monja" };

const BUILDING = [
  { icon: "🧩", title: "One HR platform", desc: "Leave, attendance, payroll, performance, hiring, onboarding and offboarding — in one product used every day by HR teams, managers and employees." },
  { icon: "💬", title: "Real-time collaboration", desc: "Team chat, channels, meetings and calls built into the same app, so work and HR live side by side." },
  { icon: "🤖", title: "An AI assistant with guardrails", desc: "Plain-language answers about HR data that only ever use what the person asking is allowed to see." },
  { icon: "📈", title: "Software built to scale", desc: "Designed for thousands of companies and tens of thousands of employees, running across several servers." },
];

const STACK = ["Next.js", "React", "TypeScript", "NestJS", "PostgreSQL", "Prisma", "Redis", "Socket.IO", "Tailwind CSS", "Docker"];

const PRINCIPLES = [
  { title: "Privacy is a feature", desc: "Every rule about who can see what is enforced on the server and covered by tests. We treat HR data the way we'd want our own treated." },
  { title: "Honest by default", desc: "On our website, in our product and with each other. If something isn't built yet, we say so." },
  { title: "Small team, real ownership", desc: "People here own a whole area — from the first idea to the last test — and see their work used by real teams." },
  { title: "Craft over noise", desc: "Fast, clear, well-tested software beats a long feature list. We'd rather ship one thing that works than five that half-work." },
];

const HIRING = [
  { step: "1", title: "We post the role here", desc: "Every opening appears on this page with a clear description of the work." },
  { step: "2", title: "A conversation, not a quiz", desc: "A short call to learn about you and what you want to work on." },
  { step: "3", title: "Real work, respectfully sized", desc: "A practical exercise close to the job, kept short so it fits around your life." },
  { step: "4", title: "A clear answer", desc: "We reply to every application, whatever the outcome." },
];

export default function CareersPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Hero */}
      <section className="relative overflow-hidden pt-32 pb-20">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-0 h-[400px] w-[600px] -translate-x-1/2 rounded-full bg-primary-600/10 blur-3xl" />
        </div>
        <div className="mx-auto max-w-4xl px-6 text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-sm font-medium text-amber-300">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            No open roles right now
          </div>
          <h1 className="text-5xl font-extrabold leading-tight tracking-tight sm:text-6xl">
            We&rsquo;re growing,{" "}
            <span className="bg-gradient-to-r from-primary-400 to-violet-400 bg-clip-text text-transparent">
              one great person at a time
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-400 leading-relaxed">
            Our team is growing step by step, and new roles will be posted right here as they open. Thank you for your patience — and for your interest in building Monja with us.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link href="/careers/introduce" className="rounded-xl bg-primary-600 px-6 py-3 text-sm font-semibold text-white hover:bg-primary-700 transition-all hover:-translate-y-0.5">
              Introduce yourself →
            </Link>
            <Link href="/about" className="rounded-xl border border-white/20 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-colors">
              About Monja
            </Link>
          </div>
        </div>
      </section>

      {/* What we're building */}
      <section className="border-t border-white/5 py-20 bg-slate-900/30">
        <div className="mx-auto max-w-6xl px-6">
          <div className="text-center mb-12">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">The work</p>
            <h2 className="text-3xl font-bold text-white">What you&rsquo;d be building</h2>
          </div>
          <div className="grid gap-6 sm:grid-cols-2">
            {BUILDING.map((b) => (
              <div key={b.title} className="flex items-start gap-4 rounded-2xl border border-white/10 bg-slate-900 p-6">
                <span className="text-3xl">{b.icon}</span>
                <div>
                  <h3 className="mb-1 font-semibold text-white">{b.title}</h3>
                  <p className="text-sm text-slate-400 leading-relaxed">{b.desc}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-10 text-center">
            <p className="mb-4 text-sm text-slate-400">Our stack</p>
            <div className="flex flex-wrap justify-center gap-2">
              {STACK.map((s) => (
                <span key={s} className="rounded-md bg-slate-800 px-3 py-1 text-xs text-slate-300">{s}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* How we work */}
      <section className="py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="text-center mb-12">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">Culture</p>
            <h2 className="text-3xl font-bold text-white">How we work</h2>
          </div>
          <div className="grid gap-6 sm:grid-cols-2">
            {PRINCIPLES.map((p) => (
              <div key={p.title} className="rounded-2xl border border-white/10 bg-slate-900 p-6">
                <h3 className="mb-2 font-semibold text-white">{p.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{p.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How we hire */}
      <section className="py-20 bg-slate-900/30 border-t border-white/5">
        <div className="mx-auto max-w-5xl px-6">
          <div className="text-center mb-12">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">When roles open</p>
            <h2 className="text-3xl font-bold text-white">How we&rsquo;ll hire</h2>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {HIRING.map((h) => (
              <div key={h.step} className="rounded-2xl border border-white/10 bg-slate-900 p-6">
                <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-primary-500/15 text-sm font-bold text-primary-300">{h.step}</div>
                <h3 className="mb-2 font-semibold text-white">{h.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{h.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Stay in touch */}
      <section className="border-t border-white/5 py-20">
        <div className="mx-auto max-w-2xl px-6 text-center">
          <h2 className="text-2xl font-bold text-white mb-3">Want to be first to hear?</h2>
          <p className="text-slate-400 mb-6">
            Tell us about yourself and the kind of work you love in a short introduction. We&rsquo;ll keep it on file and reach out when a role that fits opens.
          </p>
          <Link
            href="/careers/introduce"
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-all"
          >
            Introduce yourself →
          </Link>
        </div>
      </section>
    </div>
  );
}
