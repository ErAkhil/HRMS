import { notFound, redirect } from "next/navigation";
import { requireAuth } from "@/lib/session";
import { getEmployee, getDepartments } from "@/lib/actions/employees";
import { getEmployeeReviews } from "@/lib/actions/performance";
import { ProfilePageClient } from "./_components/profile-page-client";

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

  const [employee, departments, reviews] = await Promise.all([
    getEmployee(id),
    getDepartments(),
    getEmployeeReviews(id).catch(() => []),
  ]);

  if (!employee) notFound();

  return (
    <ProfilePageClient
      employee={employee}
      departments={departments}
      reviews={reviews}
      canManage={canManage}
      isSelf={isSelf}
    />
  );
}
