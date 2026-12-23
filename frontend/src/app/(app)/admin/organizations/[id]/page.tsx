import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrganization } from "@/lib/actions/organizations";
import { requireRole } from "@/lib/session";
import { OrgDetailsClient } from "./_components/org-details-client";

export const metadata = { title: "Organization" };

export default async function OrganizationPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const user = await requireRole("SUPER_ADMIN");
  const { id } = await params;
  const org = await getOrganization(id);
  if (!org) notFound();

  return (
    <div className="page-container">
      <div>
        <Link href="/admin/organizations" className="text-sm text-primary-600 hover:underline dark:text-primary-300">← Organizations</Link>
        <h1 className="page-title mt-1">{org.name}</h1>
        <p className="mt-0.5 text-muted">This company&apos;s people and their data are visible only to the company itself.</p>
      </div>
      <OrgDetailsClient org={org} isOwn={org.id === user.orgId} />
    </div>
  );
}
