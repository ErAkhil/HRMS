import { getProjects } from "@/lib/actions/tasks";
import { ProjectsPageClient } from "./_components/projects-page-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const projects = await getProjects().catch(orElse([]));
  return <ProjectsPageClient projects={projects} />;
}
