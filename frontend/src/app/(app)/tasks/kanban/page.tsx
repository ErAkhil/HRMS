import { getOrgTasks, getProjects, getTaskAssignees } from "@/lib/actions/tasks";
import { KanbanPageClient } from "./_components/kanban-page-client";
import { orElse } from "@/lib/or-else";
import { requireAuth } from "@/lib/session";

export const metadata = { title: "Kanban Board" };

export default async function KanbanPage() {
  const user = await requireAuth();
  const canReassign = user.role !== "EMPLOYEE";
  const [tasks, projects, assignees] = await Promise.all([
    getOrgTasks().catch(orElse([])),
    getProjects().catch(orElse([])),
    canReassign ? getTaskAssignees().catch(orElse([])) : [],
  ]);
  const openProjects = projects.filter((p) => p.status === "ACTIVE" || p.status === "ON_HOLD").map((p) => ({ id: p.id, name: p.name }));
  return <KanbanPageClient tasks={tasks} projects={openProjects} assignees={assignees} canReassign={canReassign} />;
}
