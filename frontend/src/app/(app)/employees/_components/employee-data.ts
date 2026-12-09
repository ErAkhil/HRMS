import type { SerializedEmployee } from "@/lib/actions/employees";

export type EmployeeWithDept = SerializedEmployee;

export interface EmployeeDisplay {
  id: string;
  name: string;
  title: string;
  department: string;
  email: string;
  avatar: string | null;
}

export function toEmployeeDisplay(e: EmployeeWithDept): EmployeeDisplay {
  return {
    id: e.id,
    name: `${e.firstName} ${e.lastName}`,
    title: e.title,
    department: e.department?.name ?? "—",
    email: e.email,
    avatar: e.avatarUrl,
  };
}

const DEPARTMENT_COLORS: Record<string, string> = {
  Engineering:
    "rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-medium text-primary-600 dark:bg-primary-900/20 dark:text-primary-300",
  Product:
    "rounded-full bg-violet-light px-2.5 py-0.5 text-xs font-medium text-violet-dark dark:bg-violet-dark/20 dark:text-violet-300",
  Sales:
    "rounded-full bg-emerald-light px-2.5 py-0.5 text-xs font-medium text-emerald-dark dark:bg-emerald-dark/20 dark:text-emerald",
  HR: "rounded-full bg-amber-light px-2.5 py-0.5 text-xs font-medium text-amber-dark dark:bg-amber-dark/20 dark:text-amber",
  Finance:
    "rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-dark dark:bg-sky-dark/10 dark:text-sky",
  Marketing:
    "rounded-full bg-rose-light px-2.5 py-0.5 text-xs font-medium text-rose-dark dark:bg-rose-dark/20 dark:text-rose",
};

export function departmentBadge(department: string) {
  return DEPARTMENT_COLORS[department] ?? "rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-dark-5 dark:bg-dark-3 dark:text-dark-6";
}
