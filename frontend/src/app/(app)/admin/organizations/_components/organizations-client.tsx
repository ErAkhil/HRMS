"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { StatCard } from "@/components/ui/stat-card";
import { Toast } from "@/components/ui/toast";
import type { OrgFilters, OrgPage } from "@/lib/actions/organizations";
import { CreateOrgModal } from "./create-org-modal";
import { OrgFiltersForm } from "./org-filters";
import { OrganizationsTable } from "./organizations-table";
import { PLAN_LABELS, PLAN_OPTIONS } from "./plan-labels";

interface Props {
  data: OrgPage;
  filters: OrgFilters;
  ownOrgId: string;
}

export function OrganizationsClient({ data, filters, ownOrgId }: Readonly<Props>) {
  const router = useRouter();
  const [showCreate, setShowCreate] = useState(false);
  const { toast, setToast } = useToast();
  const companies = PLAN_OPTIONS.reduce((sum, plan) => sum + data.planCounts[plan], 0);

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Organizations</h1>
          <p className="mt-0.5 text-muted">
            {companies} compan{companies === 1 ? "y" : "ies"} · Their people and data are visible only to each company
          </p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary">+ New Organization</button>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {PLAN_OPTIONS.map((plan) => <StatCard key={plan} label={PLAN_LABELS[plan]} value={data.planCounts[plan]} />)}
      </div>

      <OrgFiltersForm filters={filters} needsAdminCount={data.needsAdminCount} />
      <OrganizationsTable
        data={data}
        filters={filters}
        ownOrgId={ownOrgId}
        onNotice={setToast}
        onDeleted={(org) => { setToast(`${org.name} was deleted`); router.refresh(); }}
      />

      {showCreate && (
        <CreateOrgModal
          onClose={() => setShowCreate(false)}
          onCreated={(name, invitedEmail) => { setShowCreate(false); setToast(invitedEmail ? `${name} was created. An invitation was emailed to ${invitedEmail}.` : `${name} was created, but the invitation could not be emailed. Open the company to send it again.`); router.refresh(); }}
        />
      )}
      <Toast message={toast} />
    </div>
  );
}
