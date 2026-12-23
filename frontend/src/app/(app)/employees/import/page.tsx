import Link from "next/link";
import { requireRole } from "@/lib/session";
import { ImportClient } from "./_components/import-client";

export const metadata = { title: "Import Employees" };

export default async function ImportEmployeesPage() {
  await requireRole("HR_ADMIN", "SUPER_ADMIN");
  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <nav className="mb-1 flex items-center gap-1.5 text-xs text-dark-5 dark:text-dark-6">
            <Link href="/employees" className="hover:text-primary-600">Employees</Link>
            <span>/</span>
            <span className="text-dark dark:text-white">Import</span>
          </nav>
          <h1 className="page-title">Import employees from CSV</h1>
        </div>
      </div>
      <ImportClient />
    </div>
  );
}
