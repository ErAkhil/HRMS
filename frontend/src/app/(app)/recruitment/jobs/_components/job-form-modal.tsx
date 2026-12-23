"use client";

import { ModalDialog } from "@/components/ui/modal-dialog";
import type { JobInput } from "@/lib/actions/recruitment";
import type { JobRow } from "./job-card";

const JOB_TYPES: JobInput["type"][] = ["Full-time", "Part-time", "Contract", "Intern"];

interface Props {
  job: JobRow | null;
  departments: string[];
  error: string | null;
  isPending: boolean;
  onClose: () => void;
  onSave: (data: JobInput) => void;
}

export function JobFormModal({ job, departments, error, isPending, onClose, onSave }: Readonly<Props>) {
  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const text = (name: string) => String(fd.get(name) ?? "");
    onSave({
      title: text("title"),
      department: text("department"),
      location: text("location"),
      type: JOB_TYPES.find((t) => t === fd.get("type")) ?? "Full-time",
      description: text("description"),
      requirements: text("requirements"),
    });
  }

  return (
    <ModalDialog title={job ? "Edit Job" : "Post a Job"} busy={isPending} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="job-title" className="label-field">Title <span className="text-rose-500">*</span></label>
          <input id="job-title" name="title" required maxLength={120} defaultValue={job?.title} placeholder="e.g. Senior React Engineer" className="input-field" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="job-department" className="label-field">Department <span className="text-rose-500">*</span></label>
            <input id="job-department" name="department" required maxLength={80} defaultValue={job?.department} list="job-departments" className="input-field" />
            <datalist id="job-departments">
              {departments.map((name) => <option key={name} value={name} />)}
            </datalist>
          </div>
          <div>
            <label htmlFor="job-type" className="label-field">Type</label>
            <select id="job-type" name="type" defaultValue={job?.type ?? "Full-time"} className="input-field">
              {JOB_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="job-location" className="label-field">Location <span className="text-rose-500">*</span></label>
          <input id="job-location" name="location" required maxLength={120} defaultValue={job?.location} placeholder="e.g. Bangalore (Hybrid)" className="input-field" />
        </div>
        <div>
          <label htmlFor="job-description" className="label-field">Description</label>
          <textarea id="job-description" name="description" rows={3} maxLength={5000} defaultValue={job?.description ?? ""} className="input-field" />
        </div>
        <div>
          <label htmlFor="job-requirements" className="label-field">Requirements</label>
          <textarea id="job-requirements" name="requirements" rows={3} maxLength={5000} defaultValue={job?.requirements ?? ""} className="input-field" />
        </div>
        {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={isPending} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">
            {isPending ? "Saving…" : job ? "Save Changes" : "Post Job"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
