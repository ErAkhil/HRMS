type WithId = { id: string };

/** The first page of a chat, plus messages that came in by socket while it was loading. */
export function withLiveMessages<T extends WithId>(page: T[], current: T[], liveIds: ReadonlySet<string>): T[] {
  const inPage = new Set(page.map((m) => m.id));
  return [...page, ...current.filter((m) => liveIds.has(m.id) && !inPage.has(m.id))];
}

/** Adds a message that may already be there: a sent one comes back both as the answer and by socket. */
export function withMessage<T extends WithId>(current: T[], message: T): T[] {
  return current.some((m) => m.id === message.id) ? current : [...current, message];
}

/** Swaps a sent message in for its placeholder, without a duplicate if a reload already brought it in. */
export function settleSent<T extends WithId>(current: T[], placeholderId: string, saved: T): T[] {
  if (current.some((m) => m.id === saved.id)) return current.filter((m) => m.id !== placeholderId);
  if (current.some((m) => m.id === placeholderId)) return current.map((m) => (m.id === placeholderId ? saved : m));
  return [...current, saved];
}
