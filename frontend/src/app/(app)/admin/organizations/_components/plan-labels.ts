import type { Plan } from "@/types/domain";

export const PLAN_OPTIONS: readonly Plan[] = ["BASIC", "PRO", "PRO_PLUS", "PRO_MAX"];

export const PLAN_LABELS: Record<Plan, string> = {
  BASIC: "Basic",
  PRO: "Pro",
  PRO_PLUS: "Pro+",
  PRO_MAX: "Pro Max",
};

export const PLAN_COLORS: Record<Plan, string> = {
  BASIC: "bg-gray-2 text-dark-5 dark:bg-dark-3 dark:text-dark-6",
  PRO: "bg-sky-50 text-sky-dark dark:bg-sky-dark/10 dark:text-sky",
  PRO_PLUS: "bg-primary-50 text-primary-600 dark:bg-primary-900/20 dark:text-primary-300",
  PRO_MAX: "bg-violet-light text-violet-dark dark:bg-violet-dark/20 dark:text-violet-300",
};
