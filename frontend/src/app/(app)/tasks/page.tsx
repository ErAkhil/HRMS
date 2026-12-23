import { getMyTasks, getProjects, getTeamTaskWorkload, type TeamWorkload } from "@/lib/actions/tasks";
import { TasksPageClient } from "./_components/TasksPageClient";
import { checkRouteAccess } from "@/lib/route-access";
import { requireAuth } from "@/lib/session";
import { orElse } from "@/lib/or-else";

export default async function TasksPage() {
  const user = await requireAuth();
  const showWorkload = user.role !== "EMPLOYEE";
  const [tasks, projects, teamWorkload] = await Promise.all([
    getMyTasks().catch(orElse([])),
    getProjects().catch(orElse([])),
    showWorkload ? getTeamTaskWorkload().catch(orElse<TeamWorkload | null>(null)) : null,
  ]);

  return <TasksPageClient tasks={tasks} projects={projects} teamWorkload={teamWorkload} showWorkload={showWorkload} canSeeProjects={checkRouteAccess("/tasks/projects", user.role, user.plan) === "allowed"} />;
}
