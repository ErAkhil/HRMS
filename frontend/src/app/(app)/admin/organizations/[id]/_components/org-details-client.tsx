"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { StatCard } from "@/components/ui/stat-card";
import { Toast } from "@/components/ui/toast";
import type { Org } from "@/lib/actions/organizations";
import { DeleteOrgButton } from "../../_components/delete-org-button";
import { PlanSelect } from "../../_components/plan-select";
import { AssignAdminModal } from "./assign-admin-modal";
import { AdminWaitingCard } from "./admin-waiting-card";
import { TempPasswordCard } from "./temp-password-card";

interface Props {
  org: Org;
  isOwn: boolean;
}

export function OrgDetailsClient({ org, isOwn }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [assigning, setAssigning] = useState(false);
  const [login, setLogin] = useState<{ email: string; password: string } | null>(null);

  function handleAssigned(email: string, password: string | null, invited: boolean | null) {
    setAssigning(false);
    if (password) setLogin({ email, password });
    else if (invited === false) setToast(`${email} is now the HR admin, but the invitation email could not be sent. Use "Send invitation again" on this page`);
    else if (invited) setToast(`${email} is now the HR admin. They never signed in, so an invitation to set a password was emailed to them`);
    else setToast(`${email} is now the HR admin and signs in with their own password (Forgot password works if they lost it)`);
  }

  return (
    <>
      {/* On the page rather than in a dialog, so Escape can't lose a password that is shown only once. */}
      {login && <TempPasswordCard {...login} onNotice={setToast} onDone={() => setLogin(null)} />}

      {org.needsAdmin && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-500/40 dark:bg-amber-500/10">
          <div>
            <h2 className="section-title">This company has no active admin</h2>
            <p className="mt-1 text-muted">Nobody there can manage its people or settings until you assign an HR admin.</p>
          </div>
          <button type="button" onClick={() => setAssigning(true)} className="btn-primary">Assign HR admin</button>
        </section>
      )}

      {org.adminWaiting && <AdminWaitingCard orgId={org.id} onReplace={() => setAssigning(true)} onNotice={setToast} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Users" value={org.userCount} />
        <StatCard label="Employees" value={org.employeeCount} />
        <StatCard
          label="Created"
          value={new Date(org.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}
        />
      </div>

      <section className="card-p space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="section-title">Plan</h2>
            <p className="text-muted">Changes apply to everyone in the company straight away.</p>
          </div>
          <PlanSelect org={org} onNotice={setToast} />
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-gray-2 pt-4 dark:border-dark-3">
          <div>
            <h2 className="section-title">Delete company</h2>
            <p className="text-muted">
              {isOwn ? "You can't delete your own company." : "Removes the company and all its data permanently."}
            </p>
          </div>
          {!isOwn && <DeleteOrgButton org={org} onDeleted={() => router.push("/admin/organizations")} onError={setToast} />}
        </div>
      </section>

      {assigning && <AssignAdminModal org={org} onClose={() => setAssigning(false)} onAssigned={handleAssigned} />}
      <Toast message={toast} />
    </>
  );
}
