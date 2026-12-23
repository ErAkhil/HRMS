"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { submitIntroduction, type TalentArea } from "@/lib/actions/careers";
import { AREA_OPTIONS } from "../../_data/talent-areas";
import { IntroduceSuccess } from "./introduce-success";

const FIELD = "w-full rounded-xl border border-white/10 bg-slate-800 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500";
const LABEL = "mb-1.5 block text-sm font-medium text-slate-300";
const INTRO_MIN = 50;
const INTRO_MAX = 2000;

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

export function IntroduceForm() {
  const [intro, setIntro] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<{ name: string; email: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const length = intro.trim().length;
  const counterTone = length === 0 ? "text-slate-500" : length < INTRO_MIN || length > INTRO_MAX ? "text-amber-400" : "text-emerald-400";

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    const years = text(fd, "experienceYears");
    const payload = {
      name: text(fd, "name"),
      email: text(fd, "email"),
      phone: text(fd, "phone"),
      area: text(fd, "area") as TalentArea,
      roleTitle: text(fd, "roleTitle"),
      experienceYears: years === "" ? undefined : Number(years),
      location: text(fd, "location"),
      linkedinUrl: text(fd, "linkedinUrl"),
      portfolioUrl: text(fd, "portfolioUrl"),
      intro: text(fd, "intro"),
      consent: fd.get("consent") === "on",
      website: text(fd, "website"),
    };
    if (!payload.consent) { setError("Please agree so we can keep your introduction on file."); return; }
    startTransition(async () => {
      const res = await submitIntroduction({ ...payload, consent: true });
      if (!res.ok) { setError(res.error); return; }
      setSentTo({ name: payload.name, email: payload.email });
    });
  }

  if (sentTo) return <IntroduceSuccess name={sentTo.name} email={sentTo.email} />;

  return (
    <form onSubmit={handleSubmit} className="relative space-y-5 rounded-2xl border border-white/10 bg-slate-900 p-6 sm:p-8">
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="intro-name" className={LABEL}>Full name *</label>
          <input id="intro-name" name="name" required minLength={2} maxLength={100} autoComplete="name" className={FIELD} placeholder="Your name" />
        </div>
        <div>
          <label htmlFor="intro-email" className={LABEL}>Email *</label>
          <input id="intro-email" name="email" type="email" required maxLength={200} autoComplete="email" className={FIELD} placeholder="you@example.com" />
        </div>
        <div>
          <label htmlFor="intro-phone" className={LABEL}>Phone <span className="text-slate-500">(optional)</span></label>
          <input id="intro-phone" name="phone" type="tel" maxLength={30} autoComplete="tel" className={FIELD} placeholder="+91 98765 43210" />
        </div>
        <div>
          <label htmlFor="intro-location" className={LABEL}>Location <span className="text-slate-500">(optional)</span></label>
          <input id="intro-location" name="location" maxLength={100} className={FIELD} placeholder="City, country" />
        </div>
        <div>
          <label htmlFor="intro-area" className={LABEL}>Area you work in *</label>
          <select id="intro-area" name="area" required defaultValue="" className={FIELD}>
            <option value="" disabled>Choose one…</option>
            {AREA_OPTIONS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="intro-years" className={LABEL}>Years of experience <span className="text-slate-500">(optional)</span></label>
          <input id="intro-years" name="experienceYears" type="number" min={0} max={60} step={1} inputMode="numeric" className={FIELD} placeholder="e.g. 4" />
        </div>
      </div>

      <div>
        <label htmlFor="intro-role" className={LABEL}>Role you&rsquo;d like <span className="text-slate-500">(optional)</span></label>
        <input id="intro-role" name="roleTitle" maxLength={100} className={FIELD} placeholder="e.g. Backend engineer, HR business partner, Engineering manager" />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="intro-linkedin" className={LABEL}>LinkedIn <span className="text-slate-500">(optional)</span></label>
          <input id="intro-linkedin" name="linkedinUrl" type="url" maxLength={300} className={FIELD} placeholder="https://linkedin.com/in/…" />
        </div>
        <div>
          <label htmlFor="intro-portfolio" className={LABEL}>Portfolio or GitHub <span className="text-slate-500">(optional)</span></label>
          <input id="intro-portfolio" name="portfolioUrl" type="url" maxLength={300} className={FIELD} placeholder="https://…" />
        </div>
      </div>

      <div>
        <label htmlFor="intro-text" className={LABEL}>A short introduction *</label>
        <textarea
          id="intro-text" name="intro" required minLength={INTRO_MIN} maxLength={INTRO_MAX} rows={7}
          value={intro} onChange={(e) => setIntro(e.target.value)}
          className={`${FIELD} resize-y`}
          placeholder="What do you do best, what are you proud of, and what kind of work would you love to do at Monja?"
          aria-describedby="intro-count"
        />
        <div id="intro-count" className="mt-1.5 flex justify-between text-xs">
          <span className="text-slate-500">At least {INTRO_MIN} characters.</span>
          <span className={counterTone}>{length} / {INTRO_MAX}</span>
        </div>
      </div>

      {/* Hidden from people; bots that fill every field reveal themselves here. */}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor="intro-website">Website</label>
        <input id="intro-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <label className="flex items-start gap-3 text-sm text-slate-300">
        <input name="consent" type="checkbox" required className="mt-0.5 h-4 w-4 rounded border-white/20 bg-slate-800 text-primary-600 focus:ring-primary-500" />
        <span>
          I agree that Monja may store this information to contact me about roles.{" "}
          <Link href="/privacy" className="text-primary-400 hover:text-primary-300">Privacy policy</Link>
        </span>
      </label>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">{error}</p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-primary-600 py-3 text-sm font-semibold text-white hover:bg-primary-700 transition-all disabled:opacity-60"
      >
        {pending ? "Sending…" : "Send my introduction"}
      </button>
    </form>
  );
}
