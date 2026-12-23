import { getDepartments } from "@/lib/actions/departments";
import { DepartmentsClient } from "./_components/departments-client";

export const metadata = { title: "Departments" };

export default async function DepartmentsPage() {
  return <DepartmentsClient departments={await getDepartments()} />;
}
