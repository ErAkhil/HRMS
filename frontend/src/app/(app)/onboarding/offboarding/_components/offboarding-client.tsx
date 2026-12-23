"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { initiateOffboarding, sendOffboardingReminder } from "@/lib/actions/onboarding";
import { ExitDetailsModal } from "./exit-details-modal";
import { OffboardingCard } from "./offboarding-card";
import { NewOffboardingModal } from "./new-offboarding-modal";
import type { ActiveEmployee, OffboardingRecord, OffboardingStats } from "@/lib/actions/onboarding";

interface Props {
  records: OffboardingRecord[];
  stats: OffboardingStats;
  activeEmployees: ActiveEmployee[];
}

export function OffboardingClient({ records, stats, activeEmployees }: Readonly<Props>) {
  const router = useRouter();
  const [showModal, setShowModal] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const detailRecord = records.find((r) => r.id === detailId) ?? null;
  const [isPending, startTransition] = useTransition();
  const { toast, setToast } = useToast();

  const summaryStats = [
    { label: "Exiting This Month", value: String(stats.exitingThisMonth), color: "text-rose-dark" },
    { label: "Assets Pending", value: String(stats.assetsPending), color: "text-amber-dark" },
    { label: "Exit Interviews Pending", value: String(stats.exitInterviews), color: "text-sky-dark" },
    { label: "Checklists Completed", value: String(stats.completed), color: "text-emerald-dark" },
  ];

  function handleInitiate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setFormError(null);
    startTransition(async () => {
      try {
        const res = await initiateOffboarding({
          employeeId: fd.get("employeeId") as string,
          lastWorkingDay: fd.get("lastWorkingDay") as string,
          reason: (fd.get("reason") as string) || undefined,
        });
        if (!res.ok) {
          setFormError(res.error);
          return;
        }
        setShowModal(false);
        setToast("Offboarding process initiated successfully!");
        router.refresh();
      } catch {
        setFormError("Failed to initiate offboarding");
      }
    });
  }

  function handleSendReminder(employeeId: string) {
    startTransition(async () => {
      try {
        const result = await sendOffboardingReminder(employeeId);
        if (!result.ok) setToast(result.error);
        else setToast(result.sent ? `Reminder about ${result.name} sent to the people handling their exit` : "There is no manager or HR contact to remind");
      } catch {
        setToast("Failed to send reminder");
      }
    });
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="flex items-center gap-2 text-muted mb-1">
            <Link href="/onboarding" className="hover:text-primary-600">Onboarding</Link>
            <span>/</span>
            <span>Offboarding</span>
          </div>
          <div className="flex items-center gap-2">
            <h1 className="page-title">Offboarding</h1>
            <span className="rounded-full bg-rose-light px-2.5 py-0.5 text-xs font-medium text-rose-dark">
              {records.length} active
            </span>
          </div>
          <p className="text-muted mt-0.5">Manage employee exit workflows</p>
        </div>
        <button onClick={() => { setFormError(null); setShowModal(true); }} className="btn-primary flex items-center gap-2">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          New Offboarding
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {summaryStats.map((stat) => (
          <div key={stat.label} className="card-p">
            <p className="text-muted">{stat.label}</p>
            <p className={`mt-1 text-2xl font-bold ${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {records.length === 0 && (
          <div className="card-p col-span-2 py-10 text-center">
            <p className="text-sm text-dark-5 dark:text-dark-6">
              No active offboarding records in the last 90 days. Initiate a process using &ldquo;New Offboarding&rdquo;.
            </p>
          </div>
        )}
        {records.map((ob) => (
          <OffboardingCard
            key={ob.id}
            ob={ob}
            onViewDetails={() => setDetailId(ob.id)}
            onSendReminder={() => handleSendReminder(ob.id)}
          />
        ))}
      </div>

      {showModal && (
        <NewOffboardingModal
          employees={activeEmployees}
          error={formError}
          onClose={() => setShowModal(false)}
          onSubmit={handleInitiate}
          isPending={isPending}
        />
      )}

      {detailRecord && (
        <ExitDetailsModal
          key={detailRecord.id}
          record={detailRecord}
          onClose={() => setDetailId(null)}
          onError={setToast}
        />
      )}

      <Toast message={toast} />
    </div>
  );
}
