"use client";

import { useEffect, useState } from "react";
import { addChannelMember, getChannelMembers, type ChannelItem, type ChannelMember } from "@/lib/actions/messages";
import type { DmUser } from "@/lib/actions/dm";
import { PeoplePicker } from "./people-picker";

interface Props {
  channel: ChannelItem;
  onNotice: (message: string) => void;
  onClose: () => void;
}

export function ChannelMembersModal({ channel, onNotice, onClose }: Readonly<Props>) {
  const [members, setMembers] = useState<ChannelMember[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getChannelMembers(channel.id).then(setMembers).catch(() => setFailed(true));
  }, [channel.id]);

  async function handleAdd(person: DmUser) {
    setSaving(true);
    try {
      const result = await addChannelMember(channel.id, person.userId);
      if (!result.ok) {
        onNotice(result.error);
        return;
      }
      setMembers((prev) => [...(prev ?? []), { userId: person.userId, name: person.name, avatar: person.avatar, title: person.jobTitle }]);
      setAdding(false);
      onNotice(`${person.name} was added to #${channel.name}`);
    } catch {
      onNotice("Could not add this person");
    } finally {
      setSaving(false);
    }
  }

  if (adding) {
    return (
      <PeoplePicker
        title={`Add to #${channel.name}`}
        excludeIds={(members ?? []).map((m) => m.userId)}
        disabled={saving}
        onSelect={handleAdd}
        onClose={() => setAdding(false)}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div role="dialog" aria-modal="true" aria-label={`Members of #${channel.name}`} className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-modal dark:bg-dark-2">
        <h2 className="text-base font-bold text-dark dark:text-white">Members of #{channel.name}</h2>
        <p className="mb-3 mt-0.5 text-xs text-dark-5 dark:text-dark-6">
          {channel.isPrivate
            ? "Only these people can see this channel. Anyone you add can read its earlier messages."
            : "Everyone in the company can open this channel. These people have joined it."}
        </p>
        <div className="max-h-64 space-y-0.5 overflow-y-auto">
          {failed && <p className="py-4 text-center text-sm text-rose-600">Could not load the members.</p>}
          {!failed && !members && <p className="py-4 text-center text-sm text-dark-5">Loading...</p>}
          {members?.map((m) => (
            <div key={m.userId} className="px-3 py-2">
              <p className="text-sm font-semibold text-dark dark:text-white">{m.name}</p>
              {m.title && <p className="text-xs text-dark-5 dark:text-dark-6">{m.title}</p>}
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-3">
          <button onClick={onClose} className="flex-1 rounded-xl border border-gray-3 px-4 py-2.5 text-sm font-semibold text-dark-5 hover:bg-gray-2 dark:border-dark-3 dark:text-dark-6 dark:hover:bg-dark-3">
            Close
          </button>
          <button onClick={() => setAdding(true)} disabled={!members} className="flex-1 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">
            Add member
          </button>
        </div>
      </div>
    </div>
  );
}
