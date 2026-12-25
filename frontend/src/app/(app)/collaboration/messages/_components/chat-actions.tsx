"use client";

import { createContext, useContext } from "react";

/** Channel actions for the header and the message bubbles, without passing them through every layer. */
export type ChatActions = {
  /** Whether the caller is a member of the open channel; reading a public one doesn't make them one. */
  joined: boolean;
  busy: boolean;
  join: () => void;
  leave: () => void;
  deleteMessage: (id: string) => void;
};

const noop = () => {};
export const ChatActionsContext = createContext<ChatActions>({ joined: true, busy: false, join: noop, leave: noop, deleteMessage: noop });

export const useChatActions = () => useContext(ChatActionsContext);
