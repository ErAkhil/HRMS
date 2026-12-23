import type { Metadata } from "next";

export const metadata: Metadata = { title: "Cookie Policy — Monja" };

const COOKIE_TYPES = [
  {
    name: "Strictly necessary cookies",
    color: "text-primary-400 bg-primary-500/10 border-primary-500/30",
    canOpt: false,
    desc: "These keep you signed in and protect sign-in forms. Monja does not work without them. On secure (HTTPS) sites their names start with __Secure- or __Host-.",
    examples: [
      { name: "authjs.session-token", purpose: "Keeps you signed in", duration: "Up to 30 days, or until you sign out" },
      { name: "authjs.csrf-token", purpose: "Protects sign-in forms against cross-site request forgery", duration: "Browser session" },
      { name: "authjs.callback-url", purpose: "Remembers where to take you after signing in", duration: "Browser session" },
    ],
  },
  {
    name: "Browser storage",
    color: "text-amber-400 bg-amber-500/10 border-amber-500/30",
    canOpt: true,
    desc: "Not cookies, but small values saved in your browser's local storage. They never leave your device unless noted.",
    examples: [
      { name: "theme", purpose: "Remembers light or dark mode", duration: "Until you clear it" },
      { name: "hrms-idle-pending, hrms-idle-since", purpose: "Only if your company turns on idle tracking (Pro Max): holds away-time until it can be sent to Monja", duration: "Until it is sent" },
    ],
  },
];

export default function CookiesPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Hero */}
      <section className="pt-32 pb-12">
        <div className="mx-auto max-w-3xl px-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary-400 mb-3">Legal</p>
          <h1 className="text-4xl font-extrabold tracking-tight mb-4">Cookie Policy</h1>
          <p className="text-slate-400">Last updated: <span className="text-slate-300">December 2026</span></p>
          <p className="mt-4 text-slate-400 leading-relaxed">
            The short version: Monja only uses what it needs to keep you signed in and remember your display settings. No advertising cookies, no analytics or tracking cookies, and nothing shared with ad networks.
          </p>
        </div>
      </section>

      <section className="pb-24">
        <div className="mx-auto max-w-3xl px-6 space-y-8">

          {/* What are cookies */}
          <div className="rounded-xl border border-white/10 bg-slate-900 p-6">
            <h2 className="text-lg font-semibold text-white mb-3">What are cookies?</h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Cookies are small text files stored in your browser when you visit a website. They help the site remember information about your visit — like your login state or display preferences — to make your next visit easier and the site more useful.
            </p>
            <p className="mt-3 text-sm text-slate-400 leading-relaxed">
              Monja uses a few cookies and local storage values to make the platform work. We don&rsquo;t use analytics or advertising cookies. If that ever changes, we&rsquo;ll update this page and ask for your consent first where the law requires it.
            </p>
          </div>

          {/* Cookie types */}
          {COOKIE_TYPES.map((type) => (
            <div key={type.name} className="rounded-xl border border-white/10 bg-slate-900 p-6">
              <div className="mb-4 flex items-center gap-3">
                <h2 className="text-lg font-semibold text-white">{type.name}</h2>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${type.color}`}>
                  {type.canOpt ? "Optional" : "Required"}
                </span>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed mb-5">{type.desc}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="pb-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Name</th>
                      <th className="pb-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Purpose</th>
                      <th className="pb-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {type.examples.map((ex) => (
                      <tr key={ex.name} className="border-b border-white/5 last:border-0">
                        <td className="py-3 pr-4 font-mono text-xs text-primary-400">{ex.name}</td>
                        <td className="py-3 pr-4 text-slate-400">{ex.purpose}</td>
                        <td className="py-3 text-slate-500 whitespace-nowrap">{ex.duration}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {/* Managing cookies */}
          <div className="rounded-xl border border-white/10 bg-slate-900 p-6">
            <h2 className="text-lg font-semibold text-white mb-3">Managing your cookies</h2>
            <p className="text-sm text-slate-400 leading-relaxed mb-3">
              You can control and delete cookies through your browser settings. Note that disabling strictly necessary cookies will prevent you from logging in to Monja.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { browser: "Chrome", url: "chrome://settings/cookies" },
                { browser: "Firefox", url: "about:preferences#privacy" },
                { browser: "Safari", url: "Preferences → Privacy" },
                { browser: "Edge", url: "edge://settings/privacy" },
              ].map((b) => (
                <div key={b.browser} className="rounded-lg border border-white/5 bg-slate-800 px-4 py-3">
                  <p className="text-xs font-semibold text-white">{b.browser}</p>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">{b.url}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Contact */}
          <div className="rounded-xl border border-white/10 bg-slate-900 p-6">
            <h2 className="text-base font-semibold text-white mb-2">Questions?</h2>
            <p className="text-sm text-slate-400">
              If you have questions about our use of cookies, contact our privacy team at{" "}
              <a href="mailto:privacy@monja.app" className="text-primary-400 hover:underline">privacy@monja.app</a>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
