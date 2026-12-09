import Link from "next/link";
import { requireRole } from "@/lib/session";
import { getSecuritySettings, type SecuritySettings } from "@/lib/actions/admin";
import { StatCard } from "@/components/ui/stat-card";

export const metadata = { title: "Security Overview" };

const EMPTY: SecuritySettings = {
  org: { id: "", name: "", plan: "" },
  orgCount: 0,
  userCount: 0,
  activeCount: 0,
  recentLogins: [],
};

function formatWhen(iso: string | null) {
  if (!iso) return "Never";
  return new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export default async function SecurityPage() {
  await requireRole("SUPER_ADMIN");
  const data = await getSecuritySettings().catch(() => EMPTY);
  const inactive = data.userCount - data.activeCount;

  return (
    <div className="page-container">
      <div>
        <h1 className="page-title">Security Overview</h1>
        <p className="mt-0.5 text-muted">Account status and recent sign-in activity across the platform</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Organizations" value={data.orgCount} />
        <StatCard label="User accounts" value={data.userCount} />
        <StatCard label="Active accounts" value={data.activeCount} valueClassName="text-emerald-600" />
        <StatCard
          label="Deactivated accounts"
          value={inactive}
          valueClassName={inactive > 0 ? "text-amber-600" : undefined}
          sub="Cannot sign in"
        />
      </div>

      <div className="card card-p">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="section-title">Recent sign-ins</h2>
          <Link href="/admin/audit" className="text-sm font-medium text-primary-600 hover:text-primary-700">
            Full audit log →
          </Link>
        </div>
        {data.recentLogins.length === 0 ? (
          <p className="text-muted">No sign-ins recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="th">User</th>
                  <th className="th">Role</th>
                  <th className="th">Organization</th>
                  <th className="th">Last sign-in</th>
                </tr>
              </thead>
              <tbody>
                {data.recentLogins.map((login) => (
                  <tr key={login.email}>
                    <td className="td">{login.email}</td>
                    <td className="td">{login.role.replace("_", " ")}</td>
                    <td className="td">{login.orgName}</td>
                    <td className="td">{formatWhen(login.lastLoginAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card card-p">
        <h2 className="section-title mb-2">Account access</h2>
        <p className="text-muted">
          Activate or deactivate accounts and change roles from{" "}
          <Link href="/admin/users" className="font-medium text-primary-600 hover:text-primary-700">
            Users &amp; Roles
          </Link>
          . Deactivated users are blocked at sign-in and token refresh.
        </p>
      </div>
    </div>
  );
}
