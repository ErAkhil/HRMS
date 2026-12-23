import Link from "next/link";
import { PLANS } from "./plans";

const CHECK = "M5 13l4 4L19 7";
const CROSS = "M6 18L18 6M6 6l12 12";

function Mark({ path, className }: Readonly<{ path: string; className: string }>) {
  return (
    <svg className={`mt-0.5 h-4 w-4 shrink-0 ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d={path} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The four plan cards; the pricing page also lists what each plan leaves out. */
export function PlanCards({ showMissing = false }: Readonly<{ showMissing?: boolean }>) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
      {PLANS.map((plan) => (
        <div key={plan.name} className={`relative flex flex-col rounded-2xl p-8 ${plan.highlight ? "bg-primary-600 border-2 border-primary-400 shadow-2xl shadow-primary-500/30" : "border border-white/10 bg-slate-900"}`}>
          {plan.highlight && (
            <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-white px-4 py-1 text-xs font-bold text-primary-600">
              MOST POPULAR
            </div>
          )}
          <div className="mb-6">
            <p className={`text-sm font-semibold mb-2 ${plan.highlight ? "text-primary-100" : "text-slate-400"}`}>{plan.name}</p>
            <div className="flex items-end gap-1 mb-3">
              <span className="text-4xl font-extrabold text-white">{plan.price}</span>
              {plan.price !== "Free" && <span className={`mb-1 text-sm ${plan.highlight ? "text-primary-100" : "text-slate-400"}`}>/month</span>}
            </div>
            <p className={`text-sm leading-relaxed ${plan.highlight ? "text-primary-100" : "text-slate-400"}`}>{plan.desc}</p>
          </div>

          <ul className="flex-1 space-y-2.5 mb-8">
            {plan.features.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-sm">
                <Mark path={CHECK} className={plan.highlight ? "text-white" : "text-primary-400"} />
                <span className={plan.highlight ? "text-white" : "text-slate-300"}>{f}</span>
              </li>
            ))}
            {showMissing && plan.notIncluded.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-sm opacity-40">
                <Mark path={CROSS} className="" />
                <span className={plan.highlight ? "text-white" : "text-slate-400"}>{f}</span>
              </li>
            ))}
          </ul>

          <Link
            href={plan.href}
            className={`block rounded-xl py-3 text-center text-sm font-semibold transition-all ${plan.highlight ? "bg-white text-primary-600 hover:bg-primary-50" : "border border-white/20 text-white hover:bg-white/10"}`}
          >
            {plan.cta}
          </Link>
        </div>
      ))}
    </div>
  );
}
