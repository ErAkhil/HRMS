import { getOrgTasks } from "@/lib/actions/tasks";
import { KanbanPageClient } from "./_components/kanban-page-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Kanban Board" };

export default async function KanbanPage() {
  const tasks = await getOrgTasks().catch(orElse([]));
  return <KanbanPageClient tasks={tasks} />;
}
