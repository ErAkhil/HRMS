"use client";

import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { useSocket } from "@/hooks/use-socket";
import { DmSidebar } from "./dm-sidebar";
import { DmChatArea } from "./dm-chat-area";
import { PeoplePicker } from "./people-picker";
import { ChannelMembersModal } from "./channel-members-modal";
import { useCallActions } from "@/components/layout/calls/call-host";
import type { CallType } from "@/components/layout/calls/use-calls";
import { useChats } from "./use-chats";
import type { ChannelItem, ChannelMessage } from "@/lib/actions/messages";
import type { DmConversation, DmUser } from "@/lib/actions/dm";

interface Props {
  channels: ChannelItem[];
  conversations: DmConversation[];
  dmUsers: DmUser[];
  initialMessages: ChannelMessage[];
  initialChannelId: string | null;
}

export function MessagesPageClient({ channels, ...initial }: Readonly<Props>) {
  const [search, setSearch] = useState("");
  const [showNewDm, setShowNewDm] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const { toast, setToast } = useToast();

  const chats = useChats({ ...initial, onNotice: setToast });
  const calls = useCallActions();
  useSocket(chats.socketHandlers);

  const { mode } = chats;
  const activeChannel = channels.find((ch) => ch.id === chats.activeChannelId) ?? null;
  const activeConversation = chats.conversations.find((c) => c.id === chats.activeDmId) ?? null;

  async function handleCall(type: CallType) {
    if (mode === "channel" && activeChannel) {
      await calls.callChannel(activeChannel.id, activeChannel.name, type);
      return;
    }
    if (!activeConversation) return;
    await calls.callPerson(activeConversation.otherUserId, activeConversation.otherUserName, activeConversation.id, type);
  }

  function handleCallUser(userId: string, name: string, type: CallType) {
    chats.startTransition(async () => {
      try {
        await calls.callPerson(userId, name, await chats.ensureConversation(userId, name), type);
      } catch { setToast("Failed to start call"); }
    });
  }

  return (
    <>
      <div className="page-container">
        <div className={`flex h-[calc(100vh-10rem)] overflow-hidden rounded-xl shadow-card transition-opacity ${chats.isPending ? "opacity-70" : ""}`}>
          <DmSidebar
            channels={channels}
            conversations={chats.conversations}
            allUsers={chats.allUsers}
            activeChannelId={chats.activeChannelId}
            activeDmId={chats.activeDmId}
            mode={mode}
            search={search}
            onSelectChannel={chats.selectChannel}
            onSelectDm={chats.selectDm}
            onSearch={setSearch}
            onNewDm={() => setShowNewDm(true)}
            onStartDmWithUser={chats.openDmWith}
          />
          <DmChatArea
            mode={mode}
            channel={mode === "channel" ? activeChannel : null}
            conversation={mode === "dm" ? activeConversation : null}
            messages={chats.messages}
            hasOlder={chats.older.hasOlder}
            loadingOlder={chats.older.loading}
            onLoadOlder={chats.older.load}
            onShowMembers={() => setShowMembers(true)}
            input={chats.input}
            onInputChange={chats.setInput}
            onSend={chats.send}
            onCall={handleCall}
            onEmoji={(emoji) => chats.setInput((v) => v + emoji)}
            onStartDm={(userId, name) => chats.openDmWith(userId, name)}
            onCallUser={handleCallUser}
          />
        </div>
        <Toast message={toast} />
      </div>

      {showNewDm && (
        <PeoplePicker title="New direct message" onSelect={(u) => { setShowNewDm(false); chats.openDmWith(u.userId, u.name, u.avatar); }} onClose={() => setShowNewDm(false)} />
      )}

      {showMembers && mode === "channel" && activeChannel && (
        <ChannelMembersModal channel={activeChannel} onNotice={setToast} onClose={() => setShowMembers(false)} />
      )}
    </>
  );
}
