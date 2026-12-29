"use client";

import Link from "next/link";
import Script from "next/script";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { requestOrgUpgrade } from "@/lib/actions/organizations";
import type { BillingMonths, BillingStatus } from "@/lib/actions/billing";
import { runAction } from "@/lib/run-action";
import { FeatureTable } from "./feature-table";
import { MonthsPicker, PayButton } from "./pay-button";
import { usePlanCheckout } from "./use-plan-checkout";

type Plan = "BASIC" | "PRO" | "PRO_PLUS" | "PRO_MAX";

const PLANS: {
  id: Plan;
  name: string;
  price: string;
  description: string;
  color: string;
  badge?: string;
}[] = [
  {
    id: "BASIC",
    name: "Basic",
    price: "Free",
    description: "Core HR for small teams getting started",
    color: "border-gray-3 dark:border-dark-3",
  },
  {
    id: "PRO",
    name: "Pro",
    price: "₹2,499",
    description: "Payroll, tasks, and performance tracking",
    color: "border-sky-300 dark:border-sky-700",
  },
  {
    id: "PRO_PLUS",
    name: "Pro+",
    price: "₹4,999",
    description: "Recruitment, learning, and deep analytics",
    color: "border-primary-400 dark:border-primary-600",
    badge: "Popular",
  },
  {
    id: "PRO_MAX",
    name: "Pro Max",
    price: "₹8,999",
    description: "Everything — AI, collaboration, onboarding",
    color: "border-violet-400 dark:border-violet-600",
  },
];

const PLAN_RANK: Record<Plan, number> = { BASIC: 0, PRO: 1, PRO_PLUS: 2, PRO_MAX: 3 };

export function UpgradeClient({ currentPlan, trialing = false, billing = null }: Readonly<{ currentPlan: Plan; trialing?: boolean; billing?: BillingStatus | null }>) {
  const router = useRouter();
  const [targetPlan, setTargetPlan] = useState<Plan | null>(null);
  const [isPending, startTransition] = useTransition();
  const { toast, setToast } = useToast();
  const currentRank = PLAN_RANK[currentPlan];
  const online = !!billing?.enabled;
  const [months, setMonths] = useState<BillingMonths>(1);
  const checkout = usePlanCheckout(setToast);

  const planLabels: Record<Plan, string> = { BASIC: "Basic", PRO: "Pro", PRO_PLUS: "Pro+", PRO_MAX: "Pro Max" };

  function handleUpgrade(plan: Plan) {
    setTargetPlan(plan);
    startTransition(async () => {
      const outcome = await runAction(() => requestOrgUpgrade({ plan }));
      setTargetPlan(null);
      if (!outcome.ok) { setToast(outcome.message); return; }
      const result = outcome.data;
      setToast(
        result.applied
          ? `Plan upgraded to ${planLabels[plan]}`
          : `Upgrade request for ${planLabels[plan]} sent to your platform administrator`,
      );
      if (result.applied) router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="text-center">
        <h1 className="text-2xl font-bold text-dark dark:text-white">Choose Your Plan</h1>
        <p className="mt-1 text-sm text-dark-5 dark:text-dark-6">
          You are currently on the <span className="font-semibold text-dark dark:text-white">{planLabels[currentPlan]}</span> plan{trialing ? " (free trial)" : ""}. Prices include 18% GST.
        </p>
      </div>

      {online && billing && (
        <>
          <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
          <MonthsPicker months={months} options={billing.months} onChange={setMonths} />
        </>
      )}

      {/* Plan cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PLANS.map((plan) => {
          const rank = PLAN_RANK[plan.id];
          // During a trial every plan is a real choice for when it ends, the trial plan included.
          const isCurrent = plan.id === currentPlan && !trialing;
          const isDowngrade = rank < currentRank && !trialing;
          const offer = online ? billing?.plans.find((o) => o.plan === plan.id) : undefined;

          return (
            <div
              key={plan.id}
              className={cn(
                "relative rounded-2xl border-2 bg-white p-5 shadow-card dark:bg-dark-2 flex flex-col",
                plan.color,
                isCurrent && "ring-2 ring-primary-300 dark:ring-primary-700",
              )}
            >
              {plan.badge && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary-600 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                  {plan.badge}
                </div>
              )}
              {isCurrent && (
                <div className="mb-3 inline-flex self-start rounded-full bg-primary-50 px-2.5 py-0.5 text-[10px] font-semibold text-primary-600 dark:bg-primary-900/20 dark:text-primary-300">
                  Current Plan
                </div>
              )}
              <h2 className="text-lg font-bold text-dark dark:text-white">{plan.name}</h2>
              <div className="mt-1 flex items-end gap-1">
                <span className="text-2xl font-extrabold text-dark dark:text-white">{plan.price}</span>
                {plan.price !== "Free" && <span className="mb-0.5 text-xs text-dark-5 dark:text-dark-6">/month</span>}
              </div>
              <p className="mt-2 text-xs text-dark-5 dark:text-dark-6 flex-1">{plan.description}</p>

              {offer ? (
                <PayButton
                  offer={offer}
                  months={months}
                  gstPercent={billing?.gstPercent ?? 18}
                  renew={isCurrent}
                  busy={checkout.busy === offer.plan}
                  disabled={!!checkout.busy || isPending}
                  onPay={(p) => void checkout.pay(p, months)}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => handleUpgrade(plan.id)}
                  disabled={isCurrent || isDowngrade || isPending}
                  className={cn(
                    "mt-4 w-full rounded-lg py-2 text-sm font-semibold transition-colors",
                    isCurrent
                      ? "bg-gray-2 text-dark-5 cursor-default dark:bg-dark-3 dark:text-dark-6"
                      : isDowngrade
                      ? "bg-gray-1 text-dark-5/50 cursor-not-allowed dark:bg-dark-3/50 dark:text-dark-6/50"
                      : "bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-60",
                  )}
                >
                  {isCurrent
                    ? "Current Plan"
                    : isDowngrade
                      ? "Downgrade"
                      : isPending && targetPlan === plan.id
                        ? "Processing…"
                        : trialing
                          ? (plan.id === currentPlan ? `Keep ${plan.name}` : `Choose ${plan.name}`)
                          : "Upgrade Now"}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <FeatureTable plans={PLANS} currentPlan={currentPlan} />

      <p className="text-center text-xs text-dark-5 dark:text-dark-6">
        {online
          ? "Payments are handled securely by Razorpay: card, UPI or netbanking. To move to a lower plan or for anything else, "
          : "To change your plan, "}

        <Link href="/contact" className="text-primary-600 hover:underline dark:text-primary-400">
          contact us
        </Link>
        .
      </p>
      <Toast message={toast} />
    </div>
  );
}
