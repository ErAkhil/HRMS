import Link from "next/link";
import { getChannels, getCollaborationStats } from "@/lib/actions/collaboration";
import { countMeetingsToday } from "@/lib/actions/meetings";
import { CollaborationPageClient } from "./_components/collaboration-page-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Collaboration" };

export default async function CollaborationPage() {
  const [channels, stats, meetingsToday] = await Promise.all([
    getChannels().catch(orElse(null)),
    getCollaborationStats().catch(orElse(null)),
    countMeetingsToday().catch(orElse(0)),
  ]);

  if (!channels) {
    return (
      <div className="page-container">
        <div className="card card-p text-center">
          <h1 className="section-title">Couldn&apos;t load Collaboration</h1>
          <p className="mt-1 text-muted">The server didn&apos;t answer. Check your connection and try again in a moment.</p>
          <Link href="/collaboration" className="btn-primary mt-4 inline-block">Try again</Link>
        </div>
      </div>
    );
  }

  // The stats are rate-limited on their own; the channels still show when only they fail.
  const shownStats = { channelCount: stats?.channelCount ?? channels.length, messagesToday: stats?.messagesToday ?? null, meetingsToday };
  return <CollaborationPageClient channels={channels} stats={shownStats} />;
}
