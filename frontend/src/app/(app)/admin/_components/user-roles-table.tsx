"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { updateUserRole, setUserActive, type OrgUser, type UserFilters, type UserPage, type UserRole } from "@/lib/actions/admin";
import { RelativeTime } from "@/components/ui/relative-time";
import { Pagination } from "@/components/ui/pagination";
import { UserFiltersForm } from "../users/_components/user-filters";
import { userListHref } from "../users/_components/user-list-href";
import { InviteCell } from "../users/_components/invite-cell";
import type { UserInvitation } from "@/lib/actions/invitations";
import { ReassignReportsDialog } from "./reassign-reports-dialog";
import { runAction } from "@/lib/run-action";

function getInitials(name: string) {
  return name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);
}

/** The accounts of one company, with their roles and access. */
export function UserRolesTable({ data, filters, invitations }: Readonly<{ data: UserPage; filters: UserFilters; invitations: UserInvitation[] }>) {
  const { data: session } = useSession();
  const { toast, setToast } = useToast();
  const router = useRouter();
  const canManageSuperAdmin = session?.user?.role === "SUPER_ADMIN";
  const [leaving, setLeaving] = useState<OrgUser | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const users = data.items;
  const invitationFor = new Map(invitations.map((i) => [i.userId, i]));
  const filtered = Boolean(filters.search || filters.role);

  // Only a super admin may change another super admin.
  const isLocked = (u: OrgUser) => u.role === "SUPER_ADMIN" && !canManageSuperAdmin;

  async function handleRoleChange(userId: string, newRole: UserRole) {
    const result = await runAction(() => updateUserRole({ userId, role: newRole }));
    setToast(result.ok ? "Role updated successfully." : result.message);
    if (result.ok) router.refresh();
  }

  function toggle(u: OrgUser, reassignTo?: string | null) {
    startTransition(async () => {
      const outcome = await runAction(() => setUserActive(u.id, !u.isActive, reassignTo));
      if (!outcome.ok) {
        if (leaving) setDialogError(outcome.message);
        else setToast(outcome.message);
        return;
      }
      const result = outcome.data;
      setLeaving(null);
      const moved = result.reassigned ? ` ${result.reassigned} ${result.reassigned === 1 ? "report was" : "reports were"} moved.` : "";
      const seats = result.seatWarning?.limit
        ? ` You're using ${result.seatWarning.used} of ${result.seatWarning.limit} seats — upgrade soon.`
        : "";
      setToast(result.isActive ? `User activated.${seats}` : `User deactivated.${moved}`);
      router.refresh();
    });
  }

  function handleToggleActive(u: OrgUser) {
    // Ask where their people go before switching off someone who manages anyone.
    if (u.isActive && u.activeReports > 0) { setDialogError(null); setLeaving(u); return; }
    toggle(u);
  }

  return (
    <>
      <UserFiltersForm filters={filters} canSeeSuperAdmin={canManageSuperAdmin} />

      {/* Users Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="thead-row">
                <th className="th">User</th>
                <th className="th">Role</th>
                <th className="th">Department</th>
                <th className="th">Status</th>
                <th className="th">Last Active</th>
                <th className="th">Invitation</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="tr-body">
                  <td className="td">
                    <div className="flex items-center gap-3">
                      {u.avatarUrl ? (
                        <Image
                          src={u.avatarUrl}
                          alt={u.name}
                          width={32}
                          height={32}
                          className="h-8 w-8 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-100 text-xs font-bold text-primary-600 dark:bg-primary-900/30 dark:text-primary-300">
                          {getInitials(u.name)}
                        </span>
                      )}
                      <div>
                        <p className="text-body-medium">{u.name}</p>
                        <p className="text-muted">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="td">
                    <select
                      aria-label={`Role for ${u.name}`}
                      value={u.role}
                      disabled={u.isOwner || isLocked(u) || u.id === session?.user?.id}
                      title={u.id === session?.user?.id ? "You can't change your own role" : undefined}
                      onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                      className="input-field py-1 text-xs disabled:opacity-60"
                    >
                      {(canManageSuperAdmin || u.role === "SUPER_ADMIN") && <option value="SUPER_ADMIN">Super Admin</option>}
                      <option value="HR_ADMIN">HR Admin</option>
                      <option value="MANAGER">Manager</option>
                      <option value="EMPLOYEE">Employee</option>
                    </select>
                  </td>
                  <td className="td text-muted">{u.department}</td>
                  <td className="td">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${u.isActive ? "badge-success" : "badge-error"}`}>
                      {u.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="td text-muted"><RelativeTime value={u.lastLoginAt} /></td>
                  <td className="td"><InviteCell user={u} invitation={invitationFor.get(u.id)} onNotice={setToast} /></td>
                  <td className="td text-right">
                    {u.isOwner && u.isActive && <span className="badge badge-info">Owner · protected</span>}
                    {!isLocked(u) && !(u.isActive && (u.isOwner || u.id === session?.user?.id)) && (
                      <button
                        onClick={() => handleToggleActive(u)}
                        disabled={isPending}
                        className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                          u.isActive
                            ? "bg-rose-light text-rose-dark hover:bg-rose-dark hover:text-white"
                            : "bg-emerald-light text-emerald-dark hover:bg-emerald-dark hover:text-white"
                        }`}
                      >
                        {u.isActive ? "Deactivate" : "Activate"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-muted">
                    {filtered ? "No users match your filter." : "No users yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} hrefFor={(page) => userListHref({ ...filters, page })} />
      </div>

      {leaving && (
        <ReassignReportsDialog
          user={leaving} pending={isPending} error={dialogError}
          onConfirm={(reassignTo) => toggle(leaving, reassignTo)} onClose={() => setLeaving(null)}
        />
      )}

      <Toast message={toast} />
    </>
  );
}
