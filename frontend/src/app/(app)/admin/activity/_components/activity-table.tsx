import Link from "next/link";
import type { ActivityFilters, ActivityPage, ActivityRow } from "@/lib/actions/activity";

const FRIENDLY: Record<string, [ok: string, failed: string]> = {
  "POST /auth/login": ["Signed in", "Sign-in failed"],
  "POST /auth/google-signin": ["Signed in with Google", "Google sign-in failed"],
  "POST /auth/change-password": ["Changed password", "Password change failed"],
  "POST /auth/forgot-password": ["Requested a password reset", "Password reset request failed"],
  "POST /auth/reset-password": ["Reset password", "Password reset failed"],
  "POST /auth/logout-all": ["Signed out other devices", "Sign-out of other devices failed"],
};

function label(r: ActivityRow) {
  const f = FRIENDLY[r.action];
  if (!f) return r.action;
  return r.status >= 400 ? f[1] : f[0];
}

function statusBadge(status: number) {
  if (status >= 500) return "badge-error";
  if (status >= 400) return "badge-warning";
  return "badge-success";
}

function pageHref(filters: ActivityFilters, page: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, page })) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return `/admin/activity?${params}`;
}

export function ActivityTable({ data, filters, timeZone }: Readonly<{ data: ActivityPage; filters: ActivityFilters; timeZone: string }>) {
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return (
    <section className="card-p overflow-x-auto">
      {data.rows.length === 0 ? (
        <p className="text-muted rounded-lg border border-dashed border-gray-3 p-4 text-center dark:border-dark-3">No activity matches these filters.</p>
      ) : (
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-stroke text-xs uppercase text-dark-5 dark:border-dark-3 dark:text-dark-6">
            <tr>
              <th className="py-2 pr-4 font-medium">When</th>
              <th className="py-2 pr-4 font-medium">Who</th>
              <th className="py-2 pr-4 font-medium">Action</th>
              <th className="py-2 pr-4 font-medium">Area</th>
              <th className="py-2 pr-4 font-medium">Result</th>
              <th className="py-2 font-medium">IP</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.id} className="border-b border-gray-2 last:border-0 dark:border-dark-3">
                <td className="whitespace-nowrap py-2.5 pr-4 text-dark-5 dark:text-dark-6">
                  <time dateTime={r.at}>{new Date(r.at).toLocaleString("en-GB", { timeZone, dateStyle: "medium", timeStyle: "medium" })}</time>
                </td>
                <td className="py-2.5 pr-4 text-dark dark:text-white">{r.user}</td>
                <td className="py-2.5 pr-4 font-mono text-xs text-dark dark:text-white">{label(r)}</td>
                <td className="py-2.5 pr-4"><span className="badge-gray">{r.area}</span></td>
                <td className="py-2.5 pr-4"><span className={statusBadge(r.status)}>{r.status}</span></td>
                <td className="py-2.5 text-xs text-dark-5 dark:text-dark-6">{r.ipAddress ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="text-muted">{data.total} event{data.total === 1 ? "" : "s"} · page {data.page} of {pages}</span>
        <div className="flex gap-2">
          {data.page > 1 && <Link href={pageHref(filters, data.page - 1)} className="btn-secondary">Previous</Link>}
          {data.page < pages && <Link href={pageHref(filters, data.page + 1)} className="btn-secondary">Next</Link>}
        </div>
      </div>
    </section>
  );
}
