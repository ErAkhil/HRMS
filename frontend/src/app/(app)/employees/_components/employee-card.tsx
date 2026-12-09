import { Avatar } from "@/components/ui/avatar";
import Link from "next/link";
import { departmentBadge, type EmployeeDisplay } from "./employee-data";

export function EmployeeCard({ employee }: Readonly<{ employee: EmployeeDisplay }>) {
  return (
    <div className="rounded-xl bg-white p-5 shadow-card dark:bg-dark-2 dark:border dark:border-dark-3 flex flex-col">
      <div className="flex items-start justify-between">
        <Avatar src={employee.avatar} name={employee.name} size={52} />
        <span className={departmentBadge(employee.department)}>{employee.department}</span>
      </div>

      <div className="mt-3">
        <h3 className="text-sm font-semibold text-dark dark:text-white">{employee.name}</h3>
        <p className="text-xs text-dark-5 dark:text-dark-6">{employee.title}</p>
      </div>

      <p className="mt-2 truncate text-xs text-dark-5 dark:text-dark-6">{employee.email}</p>

      <div className="mt-auto border-t border-gray-3 pt-3 dark:border-dark-3">
        <Link
          href={`/employees/profile?id=${employee.id}`}
          className="mt-1 flex w-full items-center justify-center rounded-lg border border-gray-3 px-4 py-2 text-sm font-medium text-dark-5 hover:bg-gray-2 dark:border-dark-3 dark:text-dark-6"
        >
          View Profile
        </Link>
      </div>
    </div>
  );
}
