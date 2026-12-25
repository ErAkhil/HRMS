"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { KanbanColumn } from "./kanban-column";
import { createTask, updateTaskStatus, updateTask, deleteTask } from "@/lib/actions/tasks";
import type { SerializedTask, TaskAssignee } from "@/lib/actions/tasks";
import { TaskFormModal, confirmDelete, createPayload, updatePayload, type TaskFormValues } from "../../_components/new-task-modal";
import type { KanbanColumn as KanbanColumnType, KanbanTask, ColumnKey, Priority } from "./kanban-types";
import { runAction } from "@/lib/run-action";

const COLUMN_TO_STATUS = {
  todo: "TODO",
  inprogress: "IN_PROGRESS",
  review: "IN_REVIEW",
  done: "DONE",
} as const satisfies Record<ColumnKey, string>;

const STATUS_TO_COLUMN: Record<string, ColumnKey> = {
  TODO: "todo",
  IN_PROGRESS: "inprogress",
  IN_REVIEW: "review",
  DONE: "done",
};

const COLUMN_TO_NEXT_STATUS: Record<ColumnKey, "IN_PROGRESS" | "IN_REVIEW" | "DONE" | null> = {
  todo: "IN_PROGRESS",
  inprogress: "IN_REVIEW",
  review: "DONE",
  done: null,
};

const PRIORITY_MAP: Record<string, Priority> = {
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};

const COLUMN_CONFIG: { key: ColumnKey; label: string; headerColor: string; dotColor: string }[] = [
  { key: "todo",      label: "To Do",       headerColor: "border-gray-4",       dotColor: "bg-gray-4" },
  { key: "inprogress",label: "In Progress", headerColor: "border-primary-600",  dotColor: "bg-primary-600" },
  { key: "review",    label: "Review",      headerColor: "border-amber-dark",   dotColor: "bg-amber-dark" },
  { key: "done",      label: "Done",        headerColor: "border-emerald-dark", dotColor: "bg-emerald-dark" },
];

function toKanbanTask(t: SerializedTask): KanbanTask {
  const due = t.dueDate ? new Date(t.dueDate) : null;
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  return {
    id: t.id,
    title: t.title,
    project: t.project?.name ?? "General",
    projectColor: "indigo",
    priority: PRIORITY_MAP[t.priority] ?? "Medium",
    dueDate: due ? due.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "No due date",
    overdue: due ? due < todayStart && t.status !== "DONE" : false,
    avatar: t.assignee?.avatarUrl ?? null,
    assigneeName: t.assignee ? `${t.assignee.firstName} ${t.assignee.lastName}` : null,
    comments: 0,
    attachments: 0,
  };
}

interface Props {
  tasks: SerializedTask[];
  projects: { id: string; name: string }[];
  assignees: TaskAssignee[];
  canReassign: boolean;
}

export function KanbanPageClient({ tasks, projects, assignees, canReassign }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addColumn, setAddColumn] = useState<ColumnKey>("todo");
  const [editTask, setEditTask] = useState<SerializedTask | null>(null);
  const [isPending, startTransition] = useTransition();

  const columns: KanbanColumnType[] = COLUMN_CONFIG.map((cfg) => ({
    ...cfg,
    tasks: tasks.filter((t) => STATUS_TO_COLUMN[t.status] === cfg.key).map(toKanbanTask),
  }));

  function openAddModal(col: ColumnKey) {
    setAddColumn(col);
    setShowAddModal(true);
  }

  function handleMoveNext(taskId: string, colKey: ColumnKey) {
    const nextStatus = COLUMN_TO_NEXT_STATUS[colKey];
    if (!nextStatus) return;
    startTransition(async () => {
      const result = await runAction(() => updateTaskStatus(taskId, nextStatus));
      if (!result.ok) { setToast(result.message); return; }
      setToast("Task moved to next stage!");
      router.refresh();
    });
  }

  function handleDelete(taskId: string) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task || !confirmDelete(task.title)) return;
    startTransition(async () => {
      const result = await runAction(() => deleteTask(taskId));
      if (!result.ok) { setToast(result.message); return; }
      setToast("Task deleted.");
      router.refresh();
    });
  }

  function handleEdit(taskId: string) {
    const found = tasks.find((t) => t.id === taskId) ?? null;
    setEditTask(found);
  }

  function handleAddTask(values: TaskFormValues) {
    startTransition(async () => {
      const result = await runAction(() => createTask({ ...createPayload(values), status: COLUMN_TO_STATUS[addColumn] }));
      if (!result.ok) { setToast(result.message); return; }
      setShowAddModal(false);
      setToast("Task added to board!");
      router.refresh();
    });
  }

  function handleEditTask(values: TaskFormValues) {
    if (!editTask) return;
    startTransition(async () => {
      const result = await runAction(() => updateTask(editTask.id, updatePayload(values, canReassign)));
      if (!result.ok) { setToast(result.message); return; }
      setEditTask(null);
      setToast("Task updated!");
      router.refresh();
    });
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Kanban Board</h1>
          <p className="text-muted">Visualize and manage your workflow</p>
        </div>
        <button onClick={() => openAddModal("todo")} className="btn-primary">+ Add Task</button>
      </div>

      <div className="overflow-x-auto pb-4">
        <div className="flex min-w-max gap-4">
          {columns.map((col) => (
            <KanbanColumn
              key={col.key}
              col={col}
              openMenu={openMenu}
              setOpenMenu={setOpenMenu}
              onAddTask={openAddModal}
              onMoveNext={handleMoveNext}
              onDelete={handleDelete}
              onEdit={handleEdit}
            />
          ))}
        </div>
      </div>

      {showAddModal && (
        <TaskFormModal
          heading={`Add Task · ${COLUMN_CONFIG.find((c) => c.key === addColumn)?.label ?? ""}`}
          submitLabel="Add Task"
          canReassign={canReassign}
          assignees={assignees}
          projects={projects}
          pending={isPending}
          onClose={() => setShowAddModal(false)}
          onSubmit={handleAddTask}
        />
      )}

      {editTask && (
        <TaskFormModal
          key={editTask.id}
          heading="Edit Task"
          submitLabel="Save Changes"
          task={editTask}
          canReassign={canReassign}
          assignees={assignees}
          projects={projects}
          pending={isPending}
          onClose={() => setEditTask(null)}
          onSubmit={handleEditTask}
        />
      )}

      <Toast message={toast} />
    </div>
  );
}
