import { getChannels, getChannelMessages } from "@/lib/actions/messages";
import { getDmConversations, getDmUsers } from "@/lib/actions/dm";
import { MessagesPageClient } from "./_components/messages-page-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Messages" };

export default async function MessagesPage() {
  const [channels, conversations, dmUsers] = await Promise.all([
    getChannels().catch(orElse([])),
    getDmConversations().catch(orElse([])),
    getDmUsers().catch(orElse([])),
  ]);

  const initialMessages = channels[0]
    ? await getChannelMessages(channels[0].id).catch(orElse([]))
    : [];

  return (
    <MessagesPageClient
      channels={channels}
      conversations={conversations}
      dmUsers={dmUsers}
      initialMessages={initialMessages}
      initialChannelId={channels[0]?.id ?? null}
    />
  );
}
