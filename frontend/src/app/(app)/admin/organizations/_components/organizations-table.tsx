import Link from "next/link";
import type { Org, OrgFilters, OrgPage } from "@/lib/actions/organizations";
import { DeleteOrgButton } from "./delete-org-button";
import { orgListHref } from "./org-list-href";
import { PlanSelect } from "./plan-select";

interface Props {
  data: OrgPage;
  filters: OrgFilters;
  ownOrgId: string;
  onNotice: (message: string) => void;
  onDeleted: (org: Org) => void;
}

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function OrganizationsTable({ data, filters, ownOrgId, onNotice, onDeleted }: Readonly<Props>) {
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="thead-row">
              {["Organization", "Slug", "Plan", "Users", "Created", "Actions"].map((h) => <th key={h} className="th">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.items.map((org) => (
              <tr key={org.id} className="tr-body">
                <td className="td">
                  <Link href={`/admin/organizations/${org.id}`} className="font-medium text-primary-600 hover:underline dark:text-primary-300">{org.name}</Link>
                  {org.needsAdmin && <span className="badge-warning ml-2">Needs admin</span>}
                  <p className="text-[11px] text-dark-5 dark:text-dark-6">{org.employeeCount} employees</p>
                </td>
                <td className="td font-mono text-xs text-muted">{org.slug}</td>
                <td className="td"><PlanSelect org={org} onNotice={onNotice} /></td>
                <td className="td">{org.userCount}</td>
                <td className="td text-muted">{formatDay(org.createdAt)}</td>
                <td className="td">
                  {org.id === ownOrgId
                    ? <span className="text-muted">Your company</span>
                    : <DeleteOrgButton org={org} onDeleted={() => onDeleted(org)} onError={onNotice} />}
                </td>
              </tr>
            ))}
            {data.items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-muted">No organizations match.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-gray-2 px-5 py-3 text-sm dark:border-dark-3">
        <span className="text-muted">{data.total} found · page {data.page} of {pages}</span>
        <div className="flex gap-2">
          {data.page > 1 && <Link href={orgListHref({ ...filters, page: data.page - 1 })} className="btn-secondary">Previous</Link>}
          {data.page < pages && <Link href={orgListHref({ ...filters, page: data.page + 1 })} className="btn-secondary">Next</Link>}
        </div>
      </div>
    </div>
  );
}
