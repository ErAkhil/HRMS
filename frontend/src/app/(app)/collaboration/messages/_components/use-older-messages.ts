import { useState, type Dispatch, type RefObject, type SetStateAction } from "react";

interface Options<T> {
  /** Must match the page size of the API: a shorter page means there is nothing older. */
  pageSize: number;
  initialCount: number;
  openChatRef: RefObject<string | null>;
  messages: T[];
  setMessages: Dispatch<SetStateAction<T[]>>;
  fetchBefore: (chatId: string, messageId: string) => Promise<T[]>;
  onError: (message: string) => void;
}

export function useOlderMessages<T extends { id: string }>({ pageSize, initialCount, openChatRef, messages, setMessages, fetchBefore, onError }: Options<T>) {
  const [hasOlder, setHasOlder] = useState(initialCount >= pageSize);
  const [loading, setLoading] = useState(false);

  async function load() {
    const chatId = openChatRef.current;
    const oldest = messages[0];
    if (!chatId || !oldest || loading) return;
    setLoading(true);
    try {
      const page = await fetchBefore(chatId, oldest.id);
      if (openChatRef.current !== chatId) return;
      setMessages((prev) => {
        const known = new Set(prev.map((m) => m.id));
        return [...page.filter((m) => !known.has(m.id)), ...prev];
      });
      setHasOlder(page.length >= pageSize);
    } catch {
      if (openChatRef.current === chatId) onError("Could not load older messages");
    } finally {
      setLoading(false);
    }
  }

  /** Call with 0 when a chat starts opening, and with the size of its first page once loaded. */
  function reset(count: number) {
    setHasOlder(count >= pageSize);
  }

  return { hasOlder, loading, load, reset };
}
