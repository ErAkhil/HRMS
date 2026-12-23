"use client";

import { useEffect, useRef, useCallback } from "react";
import { getSession, useSession } from "next-auth/react";
import { io, Socket } from "socket.io-client";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:3001";
const FIRST_RETRY_MS = 2_000;
const LONGEST_RETRY_MS = 60_000;
/** A connection open this long was accepted; the server closes a refused one at once. */
const ACCEPTED_AFTER_MS = 10_000;

type EventHandlers = Record<string, (data: unknown) => void>;

/** Besides the server's events, a "connect" handler runs each time the socket connects, the first time included. */
export function useSocket(events: EventHandlers, enabled = true) {
  const { data: session } = useSession();
  const handlersRef = useRef<EventHandlers>(events);
  handlersRef.current = events;

  const socketRef = useRef<Socket | null>(null);
  const token = session?.accessToken;
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const userId = token ? session?.user?.id : undefined;

  // Not keyed on the token: it is replaced every few minutes, and reconnecting then would cut off a call.
  useEffect(() => {
    if (!userId || !enabled) return;

    // Guard against React StrictMode double-invoke: if already connected, skip
    let active = true;
    let firstAttempt = true;
    let refusals = 0;
    let connectedAt = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const socket = io(WS_URL, {
      auth: (send) => {
        if (firstAttempt) {
          firstAttempt = false;
          send({ token: tokenRef.current });
          return;
        }
        // The token may have expired since; reading the session renews it.
        getSession({ broadcast: false }).then((s) => send({ token: s?.accessToken }), () => send({}));
      },
      transports: ["websocket"],
      reconnectionDelay: FIRST_RETRY_MS,
      reconnectionDelayMax: 30_000,
    });

    socketRef.current = socket;

    socket.on("connect", () => { connectedAt = Date.now(); });
    socket.on("disconnect", (reason) => {
      // The client library retries every other kind of disconnect by itself.
      if (!active || reason !== "io server disconnect") return;
      refusals = Date.now() - connectedAt > ACCEPTED_AFTER_MS ? 0 : refusals + 1;
      retry = setTimeout(() => socket.connect(), Math.min(FIRST_RETRY_MS * 2 ** refusals, LONGEST_RETRY_MS));
    });

    const eventNames = Object.keys(handlersRef.current);
    const stableHandlers: Record<string, (data: unknown) => void> = {};

    for (const name of eventNames) {
      const handler = (data: unknown) => handlersRef.current[name]?.(data);
      stableHandlers[name] = handler;
      socket.on(name, handler);
    }

    return () => {
      active = false;
      clearTimeout(retry);
      for (const [name, handler] of Object.entries(stableHandlers)) {
        socket.off(name, handler);
      }
      // Disconnect only after the connection resolves to avoid the StrictMode
      // "closed before established" browser warning in development
      if (socket.connected) {
        socket.disconnect();
      } else {
        // An abandoned attempt must not go on retrying.
        socket.io.reconnection(false);
        socket.on("connect", () => { if (!active) socket.disconnect(); });
        socket.on("connect_error", () => { /* ignore abandoned attempt */ });
      }
      socketRef.current = null;
    };
  }, [userId, enabled]);

  const emit = useCallback((event: string, data: unknown) => {
    socketRef.current?.emit(event, data);
  }, []);

  return { emit };
}
