"use client";

import { useState } from "react";
import { giveKudos, type KudosBadge } from "@/lib/actions/recognition";
import { ColleaguePicker, type Colleague } from "./colleague-picker";
import { BADGES } from "./badges";

interface Props {
  myEmployeeId: string;
  onGiven: () => void;
  onError: (message: string) => void;
}

const MAX = 280;

export function GiveKudosForm({ myEmployeeId, onGiven, onError }: Readonly<Props>) {
  const [colleague, setColleague] = useState<Colleague | null>(null);
  const [badge, setBadge] = useState<KudosBadge>("TEAM_PLAYER");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!colleague) { onError("Pick a colleague first"); return; }
    setSending(true);
    try {
      const result = await giveKudos({ toId: colleague.id, badge, message });
      if (!result.ok) { onError(result.error); return; }
      setColleague(null);
      setMessage("");
      onGiven();
    } catch {
      onError("Couldn't send kudos. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card card-p space-y-4">
      <h2 className="section-title">Give kudos</h2>
      <ColleaguePicker selected={colleague} onSelect={setColleague} excludeId={myEmployeeId} />
      <fieldset>
        <legend className="label-field">Badge</legend>
        <div className="flex flex-wrap gap-2">
          {BADGES.map((b) => (
            <label key={b.value} className={`cursor-pointer rounded-full border px-3 py-1 text-sm ${badge === b.value ? "border-primary-600 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-200" : "border-gray-3 text-dark dark:border-dark-3 dark:text-white"}`}>
              <input type="radio" name="badge" value={b.value} checked={badge === b.value} onChange={() => setBadge(b.value)} className="sr-only" />
              {b.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="kudos-message" className="label-field">Message</label>
        <textarea
          id="kudos-message"
          required
          minLength={5}
          maxLength={MAX}
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="input-field w-full resize-none py-2"
        />
        <p className="mt-1 text-right text-xs text-muted">{message.trim().length}/{MAX}</p>
      </div>
      <div className="flex justify-end">
        <button type="submit" disabled={sending} className="btn-primary">{sending ? "Sending…" : "Send kudos"}</button>
      </div>
    </form>
  );
}
