"use client";

import { useState } from "react";
import type { SerializedTask, TaskAssignee } from "@/lib/actions/tasks";

export type TaskFormValues = {
  title: string;
  description: string;
  priority: "HIGH" | "MEDIUM" | "LOW";
  dueDate: string;
  assigneeId: string;
  projectId: string;
};

interface Props {
  heading: string;
  submitLabel: string;
  /** Given when editing. */
  task?: SerializedTask | null;
  /** Managers and HR pick who the task is for; employees can't reassign. */
  canReassign: boolean;
  assignees: TaskAssignee[];
  /** Open projects only: closed ones take no new tasks. */
  projects: { id: string; name: string }[];
  pending: boolean;
  onClose: () => void;
  onSubmit: (values: TaskFormValues) => void;
}

const asPriority = (value: string | undefined): TaskFormValues["priority"] =>
  value === "HIGH" || value === "LOW" ? value : "MEDIUM";

/** The one task form, for creating and editing on the task list and the board. */
export function TaskFormModal({ heading, submitLabel, task, canReassign, assignees, projects, pending, onClose, onSubmit }: Readonly<Props>) {
  const [values, setValues] = useState<TaskFormValues>({
    title: task?.title ?? "",
    description: task?.description ?? "",
    priority: asPriority(task?.priority),
    dueDate: task?.dueDate?.slice(0, 10) ?? "",
    assigneeId: task?.assigneeId ?? "",
    projectId: task?.projectId ?? "",
  });
  const set = (key: keyof TaskFormValues, value: string) => setValues((v) => ({ ...v, [key]: value }));
  // An employee may still put a new task in a project; moving an existing one is for managers and HR.
  const showProject = canReassign || !task;
  // Keep the current choice listed even when it is no longer offered (a closed project, someone outside reach).
  const projectOptions = task?.projectId && !projects.some((p) => p.id === task.projectId)
    ? [...projects, { id: task.projectId, name: task.project?.name ?? "Current project" }]
    : projects;
  const assigneeOptions = task?.assigneeId && !assignees.some((a) => a.id === task.assigneeId)
    ? [...assignees, { id: task.assigneeId, name: task.assignee ? `${task.assignee.firstName} ${task.assignee.lastName}` : "Current assignee" }]
    : assignees;

  return (
    <div className="modal-overlay">
      <div className="modal-panel max-w-lg p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="section-title">{heading}</h2>
          <button onClick={onClose} aria-label="Close" className="flex size-8 items-center justify-center rounded-lg text-dark-5 hover:bg-gray-2 dark:text-dark-6 dark:hover:bg-dark-3">
            <svg className="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); onSubmit(values); }} className="space-y-4">
          <div>
            <label htmlFor="task-title" className="label-field mb-1">Task Title <span className="text-rose-500">*</span></label>
            <input id="task-title" type="text" required maxLength={200} value={values.title} onChange={(e) => set("title", e.target.value)} className="input-field" />
          </div>
          <div>
            <label htmlFor="task-description" className="label-field mb-1">Description</label>
            <textarea id="task-description" rows={3} maxLength={5000} value={values.description} onChange={(e) => set("description", e.target.value)} className="input-field resize-none" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="task-priority" className="label-field mb-1">Priority</label>
              <select id="task-priority" value={values.priority} onChange={(e) => set("priority", e.target.value)} className="input-field">
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
            </div>
            <div>
              <label htmlFor="task-due-date" className="label-field mb-1">Due Date</label>
              <input id="task-due-date" name="dueDate" type="date" value={values.dueDate} onChange={(e) => set("dueDate", e.target.value)} className="input-field" />
            </div>
          </div>
          {(canReassign || showProject) && (
            <div className="grid grid-cols-2 gap-4">
              {canReassign && (
                <div>
                  <label htmlFor="task-assignee" className="label-field mb-1">Assignee</label>
                  <select id="task-assignee" value={values.assigneeId} onChange={(e) => set("assigneeId", e.target.value)} className="input-field">
                    <option value="">Unassigned</option>
                    {assigneeOptions.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
              )}
              {showProject && (
                <div>
                  <label htmlFor="task-project" className="label-field mb-1">Project</label>
                  <select id="task-project" value={values.projectId} onChange={(e) => set("projectId", e.target.value)} className="input-field">
                    <option value="">No project</option>
                    {projectOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
              )}
            </div>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={pending} className="btn-primary disabled:opacity-60">
              {pending ? "Saving…" : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** What to send when creating: empty choices are left out. */
export function createPayload(values: TaskFormValues) {
  return {
    title: values.title,
    description: values.description.trim() || undefined,
    priority: values.priority,
    dueDate: values.dueDate || undefined,
    assigneeId: values.assigneeId || undefined,
    projectId: values.projectId || undefined,
  };
}

/** What to send when editing: only the fields this person may change, with empty meaning "clear". */
export function updatePayload(values: TaskFormValues, canReassign: boolean) {
  return {
    title: values.title,
    description: values.description,
    priority: values.priority,
    dueDate: values.dueDate || null,
    ...(canReassign && { assigneeId: values.assigneeId || null, projectId: values.projectId || null }),
  };
}

/** A confirm step before a delete that can't be undone. */
export function confirmDelete(title: string) {
  return window.confirm(`Delete "${title}"? This can't be undone. A task with hours on a submitted or approved timesheet can't be deleted; mark it done instead.`);
}
