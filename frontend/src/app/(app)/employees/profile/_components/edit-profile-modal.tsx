"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateEmployee, type EmployeeProfile } from "@/lib/actions/employees";
import { PersonPicker, type PickedPerson } from "../../_components/person-picker";
import { runAction } from "@/lib/run-action";
import { PayrollIdFields, type PayrollIds } from "./payroll-id-fields";

const EMPLOYMENT_TYPES = ["Full-time", "Part-time", "Contract", "Intern"];

interface Props {
  employee: EmployeeProfile;
  departments: { id: string; name: string }[];
  /** Nobody changes their own pay or manager; a first admin may still set the 0 salary a new company starts with. */
  isSelf: boolean;
  /** A salary change dated ahead is already waiting for its day. */
  hasUpcomingSalary?: boolean;
  /** Offices for the payroll IDs section (Pro, HR); null hides it and leaves those fields unchanged. */
  offices?: { id: string; name: string }[] | null;
  onClose: () => void;
}

export function EditProfileModal({ employee, departments, isSelf, hasUpcomingSalary = false, offices = null, onClose }: Readonly<Props>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [manager, setManager] = useState<PickedPerson | null>(
    employee.manager ? { id: employee.manager.id, name: `${employee.manager.firstName} ${employee.manager.lastName}` } : null,
  );
  const [form, setForm] = useState({
    firstName: employee.firstName,
    lastName: employee.lastName,
    phone: employee.phone ?? "",
    title: employee.title,
    departmentId: employee.departmentId ?? "",
    employmentType: employee.employmentType,
    salary: employee.salary == null ? "" : String(employee.salary),
    salaryEffectiveFrom: "",
  });
  const [ids, setIds] = useState<PayrollIds>({
    pan: employee.pan ?? "",
    uan: employee.uan ?? "",
    esiNumber: employee.esiNumber ?? "",
    officeLocationId: employee.officeLocation?.id ?? "",
  });

  function set(field: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    startTransition(async () => {
      const result = await runAction(() => updateEmployee(employee.id, {
        firstName: form.firstName,
        lastName: form.lastName,
        phone: form.phone || undefined,
        title: form.title,
        departmentId: form.departmentId || undefined,
        employmentType: form.employmentType,
        salary: Number(form.salary),
        salaryEffectiveFrom: form.salaryEffectiveFrom || undefined,
        managerId: manager?.id ?? null,
        ...(offices
          ? { pan: ids.pan || null, uan: ids.uan || null, esiNumber: ids.esiNumber || null, officeLocationId: ids.officeLocationId || null }
          : {}),
      }));
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.refresh();
      onClose();
    });
  }

  const inputCls = "w-full rounded-lg border border-gray-3 bg-white px-3.5 py-2.5 text-sm text-dark focus:border-primary-600 focus:outline-none dark:border-dark-3 dark:bg-dark-3 dark:text-white dark:focus:border-primary-600";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-modal dark:bg-dark-2 max-h-[90vh] overflow-y-auto">
        <h2 className="mb-5 text-lg font-semibold text-dark dark:text-white">Edit Profile</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-dark-5 dark:text-dark-6">First Name</label>
              <input type="text" value={form.firstName} onChange={(e) => set("firstName", e.target.value)} className={inputCls} required />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-dark-5 dark:text-dark-6">Last Name</label>
              <input type="text" value={form.lastName} onChange={(e) => set("lastName", e.target.value)} className={inputCls} required />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-dark-5 dark:text-dark-6">Phone</label>
            <input type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-dark-5 dark:text-dark-6">Title / Designation</label>
            <input type="text" value={form.title} onChange={(e) => set("title", e.target.value)} className={inputCls} required />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-dark-5 dark:text-dark-6">Department</label>
            <select value={form.departmentId} onChange={(e) => set("departmentId", e.target.value)} className={inputCls}>
              <option value="">No Department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          {isSelf ? (
            <div>
              <p className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-dark-5 dark:text-dark-6">Reports to</p>
              <p className="text-sm text-dark dark:text-white">{manager?.name ?? "No manager"}</p>
            </div>
          ) : (
            <PersonPicker
              inputId="edit-employee-manager" label="Reports to" selected={manager} onSelect={setManager}
              emptyText="No manager" removeText="Remove manager" excludeId={employee.id} needsApprover
            />
          )}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-dark-5 dark:text-dark-6">Employment Type</label>
              <select value={form.employmentType} onChange={(e) => set("employmentType", e.target.value)} className={inputCls}>
                {EMPLOYMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="edit-salary" className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-dark-5 dark:text-dark-6">Annual salary</label>
              <input id="edit-salary" type="number" value={form.salary} onChange={(e) => set("salary", e.target.value)} className={inputCls} min={0} required />
            </div>
          </div>
          <div>
            <label htmlFor="edit-salary-from" className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-dark-5 dark:text-dark-6">
              Salary effective from (optional)
            </label>
            <input
              id="edit-salary-from" type="date" value={form.salaryEffectiveFrom} min={employee.startDate.slice(0, 10)}
              onChange={(e) => set("salaryEffectiveFrom", e.target.value)} className={inputCls}
            />
            <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">
              Left empty, a new annual salary applies from today. A later date keeps the current salary until then; payroll
              splits the month it changes in by calendar days.
              {hasUpcomingSalary && " A change dated ahead is already scheduled: see Salary history."}
            </p>
          </div>

          {offices && <PayrollIdFields ids={ids} offices={offices} onChange={setIds} inputCls={inputCls} />}

          {isSelf && (
            <p className="text-xs text-dark-5 dark:text-dark-6">
              Your manager can only be changed by another HR admin. So can your salary, unless you are the company&apos;s only
              active HR admin or super admin.
            </p>
          )}
          {error && <p className="text-sm text-rose-600">{error}</p>}

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-gray-3 bg-white px-5 py-2.5 text-sm font-medium text-dark hover:bg-gray-2 dark:border-dark-3 dark:bg-dark-2 dark:text-white">
              Cancel
            </button>
            <button type="submit" disabled={isPending} className="rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60">
              {isPending ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
