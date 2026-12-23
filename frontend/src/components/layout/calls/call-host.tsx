"use client";

import { createContext, useContext, useMemo, useRef, type PropsWithChildren } from "react";
import { Toast } from "@/components/ui/toast";
import { useSocket } from "@/hooks/use-socket";
import { useToast } from "@/hooks/use-toast";
import { ActiveCallOverlay, IncomingCallModal } from "./call-modal";
import { useCalls, type CallType } from "./use-calls";

interface CallActions {
  callPerson: (peerId: string, peerName: string, conversationId: string, type: CallType) => Promise<void>;
  callChannel: (channelId: string, channelName: string, type: CallType) => Promise<void>;
}

const CallContext = createContext<CallActions | null>(null);

export function useCallActions(): CallActions {
  const actions = useContext(CallContext);
  if (!actions) throw new Error("useCallActions needs CallHost around it");
  return actions;
}

/** Rings and holds calls on every page, so moving around the app neither misses nor ends one. */
export function CallHost({ enabled, children }: PropsWithChildren<{ enabled: boolean }>) {
  const { toast, setToast } = useToast();
  const emitRef = useRef<(event: string, data: unknown) => void>(() => null);
  const calls = useCalls({ emitRef, onNotice: setToast });
  const { emit } = useSocket(calls.socketHandlers, enabled);
  emitRef.current = emit;

  const callsRef = useRef(calls);
  callsRef.current = calls;
  const actions = useMemo<CallActions>(() => ({
    callPerson: (...args) => callsRef.current.callPerson(...args),
    callChannel: (...args) => callsRef.current.callChannel(...args),
  }), []);

  const { incomingCall, activeCall } = calls;
  return (
    <CallContext.Provider value={actions}>
      {children}
      {incomingCall && !activeCall && (
        <IncomingCallModal
          callerName={incomingCall.callerName}
          channelName={incomingCall.channelName}
          type={incomingCall.type}
          onAccept={calls.accept}
          onReject={calls.reject}
        />
      )}
      {activeCall && (
        <ActiveCallOverlay
          peerName={activeCall.peerName}
          type={activeCall.type}
          answered={activeCall.connectedTo !== null}
          localStream={calls.localStream}
          remoteStream={calls.remoteStream}
          isMuted={calls.isMuted}
          isCamOff={calls.isCamOff}
          onToggleMute={calls.toggleMute}
          onToggleCam={calls.toggleCam}
          onEnd={calls.end}
        />
      )}
      <Toast message={toast} />
    </CallContext.Provider>
  );
}
