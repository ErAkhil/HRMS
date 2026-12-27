import { notFound, redirect } from "next/navigation";
import { requireAuth } from "@/lib/session";
import { getEmployee, getDepartments, getSalaryHistory } from "@/lib/actions/employees";
import { getEmployeeReviews } from "@/lib/actions/performance";
import { ProfilePageClient } from "./_components/profile-page-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Employee Profile" };

interface Props {
  searchParams: Promise<{ id?: string }>;
}

export default async function EmployeeProfilePage({ searchParams }: Props) {
  const user = await requireAuth();
  const { id } = await searchParams;
  if (!id) redirect("/employees");

  const canManage = user.role === "HR_ADMIN" || user.role === "SUPER_ADMIN";
  const isSelf = user.employeeId === id;
  const canSeeReviews = isSelf || user.role !== "EMPLOYEE";

  const [employee, departments, reviews, salaryHistory] = await Promise.all([
    getEmployee(id),
    getDepartments(),
    canSeeReviews ? getEmployeeReviews(id).catch(orElse([])) : [],
    // Pay history is HR's and the person's own; the API checks it again.
    canManage || isSelf ? getSalaryHistory(id).catch(orElse(null)) : null,
  ]);

  if (!employee) notFound();
  const canManageLogin = canManage && !isSelf && (user.role === "SUPER_ADMIN" || employee.role !== "SUPER_ADMIN");
  // Only a super admin edits a super admin, the same rule the API applies.
  const canEdit = canManage && (user.role === "SUPER_ADMIN" || employee.role !== "SUPER_ADMIN");

  return (
    <ProfilePageClient
      employee={employee}
      departments={departments}
      reviews={reviews}
      salaryHistory={salaryHistory}
      canManage={canEdit}
      canManageLogin={canManageLogin}
      isSelf={isSelf}
      canSeeReviews={canSeeReviews}
    />
  );
}
