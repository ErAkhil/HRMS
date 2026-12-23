import { getChannels, getCollaborationStats } from "@/lib/actions/collaboration";
import { countMeetingsToday } from "@/lib/actions/meetings";
import { CollaborationPageClient } from "./_components/collaboration-page-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Collaboration" };

export default async function CollaborationPage() {
  const [channels, stats, meetingsToday] = await Promise.all([
    getChannels(),
    getCollaborationStats(),
    countMeetingsToday().catch(orElse(0)),
  ]);

  return <CollaborationPageClient channels={channels} stats={{ ...stats, meetingsToday }} />;
}
