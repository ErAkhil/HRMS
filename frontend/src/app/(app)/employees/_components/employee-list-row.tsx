import { Avatar } from "@/components/ui/avatar";
import Link from "next/link";
import { departmentBadge, type EmployeeDisplay } from "./employee-data";

export function EmployeeListRow({ employee }: Readonly<{ employee: EmployeeDisplay }>) {
  return (
    <div className="flex items-center gap-4 rounded-xl bg-white px-5 py-4 shadow-card dark:bg-dark-2 dark:border dark:border-dark-3">
      <Avatar src={employee.avatar} name={employee.name} size={42} className="shrink-0" />

      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-dark dark:text-white">{employee.name}</p>
        <p className="text-xs text-dark-5 dark:text-dark-6">{employee.title}</p>
      </div>

      <span className={`hidden sm:inline-flex ${departmentBadge(employee.department)}`}>{employee.department}</span>

      <p className="hidden w-48 truncate text-xs text-dark-5 dark:text-dark-6 lg:block">{employee.email}</p>

      <Link
        href={`/employees/profile?id=${employee.id}`}
        className="shrink-0 rounded-lg border border-gray-3 px-4 py-2 text-sm font-medium text-dark-5 hover:bg-gray-2 dark:border-dark-3 dark:text-dark-6"
      >
        View
      </Link>
    </div>
  );
}
