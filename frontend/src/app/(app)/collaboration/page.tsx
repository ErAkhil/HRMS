import { getChannels, getCollaborationStats } from "@/lib/actions/collaboration";
import { getMeetings } from "@/lib/actions/meetings";
import { CollaborationPageClient } from "./_components/collaboration-page-client";

export const metadata = { title: "Collaboration" };

export default async function CollaborationPage() {
  const [channels, stats, meetings] = await Promise.all([
    getChannels(),
    getCollaborationStats(),
    getMeetings().catch(() => []),
  ]);
  const today = new Date().toDateString();
  const meetingsToday = meetings.filter((m) => new Date(m.scheduledAt).toDateString() === today).length;

  return <CollaborationPageClient channels={channels} stats={{ ...stats, meetingsToday }} />;
}
