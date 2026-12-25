"use client";

import { useEffect, useRef, useCallback } from "react";
import { getSession, useSession } from "next-auth/react";
import { io, Socket } from "socket.io-client";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:3001";
const FIRST_RETRY_MS = 2_000;
const LONGEST_RETRY_MS = 60_000;
/** A connection open this long was accepted; the server closes a refused one at once. */
const ACCEPTED_AFTER_MS = 10_000;
/** Kept open this long after the last user leaves, so moving between pages reuses the connection. */
const LINGER_MS = 3_000;

type EventHandlers = Record<string, (data: unknown) => void>;

/** One connection per tab, shared by every component that listens, and closed when the last one unmounts. */
type Shared = { socket: Socket; userId: string; users: number; dispose: () => void; linger?: ReturnType<typeof setTimeout> };

let shared: Shared | null = null;
let latestToken: string | undefined;

function open(userId: string): Shared {
  let active = true;
  let firstAttempt = true;
  let refusals = 0;
  let connectedAt = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const socket = io(WS_URL, {
    auth: (send) => {
      if (firstAttempt) {
        firstAttempt = false;
        send({ token: latestToken });
        return;
      }
      // The token may have expired since; reading the session renews it.
      getSession({ broadcast: false }).then((s) => send({ token: s?.accessToken }), () => send({}));
    },
    transports: ["websocket"],
    reconnectionDelay: FIRST_RETRY_MS,
    reconnectionDelayMax: 30_000,
  });

  socket.on("connect", () => { connectedAt = Date.now(); });
  socket.on("disconnect", (reason) => {
    // The client library retries every other kind of disconnect by itself.
    if (!active || reason !== "io server disconnect") return;
    refusals = Date.now() - connectedAt > ACCEPTED_AFTER_MS ? 0 : refusals + 1;
    retry = setTimeout(() => socket.connect(), Math.min(FIRST_RETRY_MS * 2 ** refusals, LONGEST_RETRY_MS));
  });

  const dispose = () => {
    active = false;
    clearTimeout(retry);
    if (socket.connected) {
      socket.disconnect();
    } else {
      // An abandoned attempt must not go on retrying, nor warn "closed before established".
      socket.io.reconnection(false);
      socket.on("connect", () => socket.disconnect());
      socket.on("connect_error", () => { /* ignore abandoned attempt */ });
    }
  };
  return { socket, userId, users: 0, dispose };
}

function acquire(userId: string): Socket {
  if (shared && shared.userId !== userId) {
    clearTimeout(shared.linger);
    shared.dispose();
    shared = null;
  }
  shared ??= open(userId);
  clearTimeout(shared.linger);
  shared.users += 1;
  return shared.socket;
}

function release(socket: Socket) {
  const current = shared;
  if (!current || current.socket !== socket) return;
  current.users -= 1;
  if (current.users > 0) return;
  current.linger = setTimeout(() => {
    if (shared !== current || current.users > 0) return;
    current.dispose();
    shared = null;
  }, LINGER_MS);
}

/** Besides the server's events, a "connect" handler runs each time the socket connects, the first time included. */
export function useSocket(events: EventHandlers, enabled = true) {
  const { data: session } = useSession();
  const handlersRef = useRef<EventHandlers>(events);
  handlersRef.current = events;

  const socketRef = useRef<Socket | null>(null);
  const token = session?.accessToken;
  if (token) latestToken = token;
  const userId = token ? session?.user?.id : undefined;

  // Not keyed on the token: it is replaced every few minutes, and reconnecting then would cut off a call.
  useEffect(() => {
    if (!userId || !enabled) return;
    const socket = acquire(userId);
    socketRef.current = socket;

    let mounted = true;
    const stableHandlers: EventHandlers = {};
    for (const name of Object.keys(handlersRef.current)) {
      const handler = (data: unknown) => handlersRef.current[name]?.(data);
      stableHandlers[name] = handler;
      socket.on(name, handler);
    }
    // The shared connection may already be open: this component still gets its first "connect".
    if (socket.connected && stableHandlers.connect) queueMicrotask(() => { if (mounted) stableHandlers.connect?.(undefined); });

    return () => {
      mounted = false;
      for (const [name, handler] of Object.entries(stableHandlers)) socket.off(name, handler);
      socketRef.current = null;
      release(socket);
    };
  }, [userId, enabled]);

  const emit = useCallback((event: string, data: unknown) => {
    socketRef.current?.emit(event, data);
  }, []);

  return { emit };
}
