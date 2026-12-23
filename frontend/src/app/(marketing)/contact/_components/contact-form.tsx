"use client";

import { useState } from "react";

const TOPICS = ["General inquiry", "Sales & pricing", "Free trial request", "Help setting up", "Technical support", "Data & privacy request", "Partnership", "Other"];
const FIELD = "w-full rounded-xl border border-white/10 bg-slate-800 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500";

export function ContactForm() {
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const payload = {
      firstName: String(fd.get("firstName") ?? ""),
      lastName: String(fd.get("lastName") ?? ""),
      email: String(fd.get("email") ?? ""),
      company: String(fd.get("company") ?? "") || undefined,
      topic: String(fd.get("topic") ?? "General inquiry"),
      message: String(fd.get("message") ?? ""),
    };
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "Could not send your message. Please try again.");
        return;
      }
      setSubmitted(true);
    } catch {
      setError("Network error — please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (submitted) {
    return (
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-10 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/20">
          <svg className="h-7 w-7 text-emerald-400" viewBox="0 0 24 24" fill="none">
            <path d="M5 13l4 4L19 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <h3 className="text-xl font-bold text-white mb-2">Message sent!</h3>
        <p className="text-slate-400">Thanks for reaching out. Your message is with our team, and we&rsquo;ll reply to the email you gave us.</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl border border-white/10 bg-slate-900 p-8 space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-first" className="mb-1.5 block text-sm font-medium text-slate-300">First name</label>
          <input id="contact-first" name="firstName" required maxLength={80} className={FIELD} />
        </div>
        <div>
          <label htmlFor="contact-last" className="mb-1.5 block text-sm font-medium text-slate-300">Last name</label>
          <input id="contact-last" name="lastName" required maxLength={80} className={FIELD} />
        </div>
      </div>

      <div>
        <label htmlFor="contact-email" className="mb-1.5 block text-sm font-medium text-slate-300">Work email</label>
        <input id="contact-email" name="email" required type="email" className={FIELD} placeholder="you@company.com" />
      </div>

      <div>
        <label htmlFor="contact-company" className="mb-1.5 block text-sm font-medium text-slate-300">Company</label>
        <input id="contact-company" name="company" maxLength={120} className={FIELD} placeholder="Your company name (optional)" />
      </div>

      <div>
        <label htmlFor="contact-topic" className="mb-1.5 block text-sm font-medium text-slate-300">Topic</label>
        <select id="contact-topic" name="topic" className={FIELD}>
          {TOPICS.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>

      <div>
        <label htmlFor="contact-message" className="mb-1.5 block text-sm font-medium text-slate-300">Message</label>
        <textarea id="contact-message" name="message" required minLength={5} maxLength={2000} rows={5} className={`${FIELD} resize-none`} placeholder="Tell us about your team and how we can help..." />
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-primary-600 py-3 text-sm font-semibold text-white hover:bg-primary-700 transition-all disabled:opacity-60"
      >
        {loading ? "Sending..." : "Send message"}
      </button>
    </form>
  );
}
