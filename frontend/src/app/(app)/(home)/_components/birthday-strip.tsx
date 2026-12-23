"use client";

import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import type { CelebrationItem } from "@/lib/actions/celebrations";
import { getOrCreateConversation, sendDmMessage } from "@/lib/actions/dm";

interface Props {
  celebrations: CelebrationItem[];
  canMessage: boolean;
}

function CelebrationEmpty() {
  return (
    <div className="card-p">
      <h3 className="section-title">Celebrations this week</h3>
      <p className="mt-3 text-sm text-dark-5 dark:text-dark-6">No upcoming anniversaries this week.</p>
    </div>
  );
}

function CelebrationCard({
  person,
  isWished,
  canMessage,
  onWish,
}: Readonly<{ person: CelebrationItem; isWished: boolean; canMessage: boolean; onWish: (person: CelebrationItem) => void }>) {
  let action: React.ReactNode = null;
  if (isWished) {
    action = <button disabled className="ml-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-300 cursor-default">Wished ✓</button>;
  } else if (canMessage && !person.isSelf) {
    action = (
      <button
        onClick={() => onWish(person)}
        className="ml-1 rounded-lg bg-primary-50 px-2.5 py-1.5 text-[10px] font-semibold text-primary-600 transition-colors hover:bg-primary-100 dark:bg-primary-900/20 dark:text-primary-300 dark:hover:bg-primary-900/30"
      >
        Wish
      </button>
    );
  }
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-gray-3 px-3 py-2.5 dark:border-dark-3">
      <Avatar src={person.avatarUrl} name={person.name} size={36} />
      <div>
        <p className="text-xs font-semibold text-dark dark:text-white">{person.name}</p>
        <p className="text-[10px] text-dark-5 dark:text-dark-6">{person.label}</p>
      </div>
      {action}
    </div>
  );
}

export function BirthdayStrip({ celebrations, canMessage }: Readonly<Props>) {
  const [wished, setWished] = useState<Set<string>>(new Set());
  const { toast, setToast } = useToast();

  const handleWish = async (person: CelebrationItem) => {
    setWished((prev) => new Set(prev).add(person.id));
    try {
      const { id } = await getOrCreateConversation(person.userId);
      const years = `${person.yearsOfService} year${person.yearsOfService === 1 ? "" : "s"}`;
      const sent = await sendDmMessage(id, `Happy work anniversary, ${person.name.split(" ")[0]}! 🎉 Congratulations on ${years}.`);
      if (!sent.ok) throw new Error(sent.error);
      setToast(`Wish sent to ${person.name} as a direct message`);
    } catch {
      setWished((prev) => {
        const next = new Set(prev);
        next.delete(person.id);
        return next;
      });
      setToast("Could not send wish. Please try again.");
    }
  };

  if (celebrations.length === 0) {
    return <CelebrationEmpty />;
  }

  return (
    <div className="card-p">
      <div className="flex items-center justify-between">
        <h3 className="section-title">Celebrations this week</h3>
        <span className="rounded-full bg-amber-light px-2 py-0.5 text-[10px] font-bold text-amber-dark dark:bg-amber-dark/20 dark:text-amber">{celebrations.length} upcoming</span>
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        {celebrations.map((person) => (
          <CelebrationCard key={person.id} person={person} isWished={wished.has(person.id)} canMessage={canMessage} onWish={handleWish} />
        ))}
      </div>
      <Toast message={toast} />
    </div>
  );
}
