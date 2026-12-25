import Link from "next/link";
import { redirect, unstable_rethrow } from "next/navigation";
import { getDepartments, getEmployeeOverview, getEmployees, type EmployeeFilters } from "@/lib/actions/employees";
import { lastPageOf, pageParam } from "@/lib/paging";
import { requireAuth } from "@/lib/session";
import { EmployeeDirectory } from "./_components/employee-directory";
import { employeeListHref } from "./_components/employee-list-href";
import { EmployeesKpiRow } from "./_components/employees-kpi-row";
import { EmployeesDeptBreakdown } from "./_components/employees-dept-breakdown";
import { EmployeesRecentJoiners } from "./_components/employees-recent-joiners";
import { EmployeesActionItems } from "./_components/employees-action-items";
import { DEPT_COLORS, deptBadgeColor, employmentTypes } from "./_data/employees-data";

const RECENT_JOINERS = 6;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

async function load(sp: Awaited<SearchParams>) {
  const departments = await getDepartments();
  const filters: EmployeeFilters = {
    page: pageParam(sp.page),
    search: one(sp.search).slice(0, 100) || undefined,
    departmentId: departments.find((d) => d.id === sp.dept || d.name === sp.dept)?.id,
    sort: sp.sort === "newest" ? "newest" : undefined,
  };
  const [employees, overview, newest] = await Promise.all([
    getEmployees(filters),
    getEmployeeOverview(),
    getEmployees({ sort: "newest", pageSize: RECENT_JOINERS }),
  ]);
  return { departments, filters, employees, overview, newJoiners: newest.items };
}

export default async function EmployeesPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const user = await requireAuth();
  const loaded = await load(await searchParams).catch((err: unknown) => {
    unstable_rethrow(err);
    return null;
  });
  // An empty company would look as if everyone was deleted, so a failed load says so instead.
  if (!loaded) {
    return (
      <div className="p-4 md:p-6">
        <h1 className="text-2xl font-bold text-dark dark:text-white">Employees</h1>
        <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/40 dark:bg-rose-900/20 dark:text-rose-300">
          <p className="font-medium">Couldn&apos;t load employees.</p>
          <p className="mt-1">The server didn&apos;t answer. Nothing has changed; please try again in a moment.</p>
          <Link href="/employees" className="mt-3 inline-block font-medium text-rose-700 underline dark:text-rose-300">Try again</Link>
        </div>
      </div>
    );
  }
  const { departments, filters, employees, overview, newJoiners } = loaded;

  const lastPage = lastPageOf(employees);
  if (employees.page > lastPage) redirect(employeeListHref({ ...filters, page: lastPage }));

  const totalEmployees = overview.total;
  const deptBreakdown = overview.departments.map(({ name, count }, i) => ({
    name: name ?? "Other",
    count,
    color: DEPT_COLORS[i % DEPT_COLORS.length],
  }));
  const etBreakdown = employmentTypes.map((et) => {
    const count = overview.employmentTypes.find((t) => t.name === et.label)?.count ?? 0;
    return { ...et, count, pct: totalEmployees > 0 ? Math.round((count / totalEmployees) * 100) : 0 };
  });

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <nav className="mb-1 flex items-center gap-1.5 text-sm text-dark-5 dark:text-dark-6">
            <Link href="/dashboard" className="hover:text-primary-600">Dashboard</Link>
            <span>/</span>
            <span className="text-dark dark:text-white">Employees</span>
          </nav>
          <h1 className="text-2xl font-bold text-dark dark:text-white">Employees</h1>
          <p className="mt-0.5 text-sm text-dark-5 dark:text-dark-6">{totalEmployees} employees</p>
        </div>
      </div>

      <EmployeesKpiRow
        totalEmployees={totalEmployees}
        activeEmployees={totalEmployees}
        deptCount={deptBreakdown.length}
      />

      <EmployeesDeptBreakdown
        totalEmployees={totalEmployees}
        deptBreakdown={deptBreakdown}
        etBreakdown={etBreakdown}
      />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <EmployeesRecentJoiners newJoiners={newJoiners} deptBadgeColor={deptBadgeColor} />
        <EmployeesActionItems />
      </div>

      <div>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-dark dark:text-white">All Employees</h2>
            <p className="mt-0.5 text-sm text-dark-5 dark:text-dark-6">Search, filter, and manage your full workforce</p>
          </div>
        </div>
        <EmployeeDirectory data={employees} filters={filters} departments={departments} totalCount={totalEmployees} canImport={user.role === "HR_ADMIN" || user.role === "SUPER_ADMIN"} />
      </div>
    </div>
  );
}
