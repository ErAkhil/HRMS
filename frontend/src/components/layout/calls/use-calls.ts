import { useEffect, useRef, useState, type RefObject } from "react";
import { useSession } from "next-auth/react";
import { useCallMedia } from "./use-call-media";

export type CallType = "audio" | "video";
interface CallInvite { callerId: string; callerName: string; conversationId?: string; channelId?: string; channelName?: string | null; type: CallType; }
interface CallReply { calleeId: string; channelId?: string | null; }
interface Signal { fromId: string; channelId?: string | null; lost?: boolean; }
interface ActiveCall {
  peerName: string;
  type: CallType;
  /** The colleague called or calling; null while a channel call is still ringing. */
  peerId: string | null;
  conversationId?: string;
  channelId?: string;
  outgoing: boolean;
  /** Set once the call is answered. Signals from anyone else are ignored. */
  connectedTo: string | null;
  answeredAt: number | null;
}

const RING_MS = 45_000;

interface Options {
  /** Filled in by the host once its socket exists. */
  emitRef: RefObject<(event: string, data: unknown) => void>;
  onNotice: (message: string) => void;
}

const sameChannel = (a: { channelId?: string | null }, b: { channelId?: string | null }) => (a.channelId ?? null) === (b.channelId ?? null);

export function useCalls({ emitRef, onNotice }: Options) {
  const { data: session } = useSession();
  const myId = session?.user?.id;
  const media = useCallMedia();
  const [incomingCall, setIncomingCall] = useState<CallInvite | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  // Signals arrive faster than React renders, so the handlers decide on these and never on the state.
  const incomingRef = useRef<CallInvite | null>(null);
  const activeRef = useRef<ActiveCall | null>(null);
  const startingRef = useRef(false);

  function setIncoming(call: CallInvite | null) {
    incomingRef.current = call;
    setIncomingCall(call);
  }

  function setActive(call: ActiveCall | null) {
    activeRef.current = call;
    setActiveCall(call);
  }

  function connect(peerId: string) {
    media.connect(
      (candidate) => emitRef.current("call:ice-candidate", { targetId: peerId, candidate }),
      () => { onNotice("The call lost its connection."); hangUpRef.current(); },
    );
  }

  function teardown() {
    const call = activeRef.current;
    const incoming = incomingRef.current;
    media.close();
    setActive(null);
    // Two people who called each other at once: ending one call ends the other. Any other waiting call rings now.
    if (call?.conversationId && incoming && !incoming.channelId && incoming.callerId === call.peerId) setIncoming(null);
  }

  function hangUp() {
    const call = activeRef.current;
    if (!call) return;
    const duration = call.answeredAt ? Math.floor((Date.now() - call.answeredAt) / 1000) : 0;
    const target = call.channelId ? { channelId: call.channelId } : { targetId: call.peerId, conversationId: call.conversationId };
    emitRef.current("call:end", { ...target, callType: call.type, duration });
    teardown();
  }

  const hangUpRef = useRef(hangUp);
  hangUpRef.current = hangUp;
  // Signing out or closing the tab removes the call controls, so the call must not go on without them.
  useEffect(() => {
    const leave = () => hangUpRef.current();
    globalThis.addEventListener("pagehide", leave);
    return () => { globalThis.removeEventListener("pagehide", leave); leave(); };
  }, []);

  useEffect(() => {
    if (!incomingCall) return;
    const timer = setTimeout(() => { if (incomingRef.current === incomingCall) setIncoming(null); }, RING_MS);
    return () => clearTimeout(timer);
  }, [incomingCall]);

  const ringing = activeCall?.outgoing && !activeCall.connectedTo ? activeCall : null;
  useEffect(() => {
    if (!ringing) return;
    const timer = setTimeout(() => {
      if (activeRef.current !== ringing) return;
      onNotice("No answer.");
      hangUpRef.current();
    }, RING_MS);
    return () => clearTimeout(timer);
  }, [ringing, onNotice]);

  async function negotiate(step: () => Promise<unknown>) {
    try {
      await step();
    } catch {
      onNotice("Could not connect the call");
      hangUpRef.current();
    }
  }

  // ─── Socket handlers ──────────────────────────────────────────────────────────
  function handleInvite(data: unknown) {
    const invite = data as CallInvite;
    if (invite.callerId === myId) return;
    // Someone answering a call right now must not have it swapped for another one.
    if (startingRef.current && incomingRef.current) return;
    setIncoming(invite);
  }

  async function handleAccepted(data: unknown) {
    const reply = data as CallReply;
    const call = activeRef.current;
    if (!call?.outgoing || !sameChannel(call, reply)) return;
    if (!call.channelId && call.peerId !== reply.calleeId) return;
    if (call.connectedTo) {
      if (call.channelId) emitRef.current("call:answered", { channelId: call.channelId, calleeId: call.connectedTo });
      return;
    }
    const { calleeId } = reply;
    setActive({ ...call, peerId: calleeId, connectedTo: calleeId, answeredAt: Date.now() });
    if (call.channelId) emitRef.current("call:answered", { channelId: call.channelId, calleeId });
    await negotiate(async () => {
      connect(calleeId);
      const offer = await media.createOffer();
      if (offer) emitRef.current("call:offer", { targetId: calleeId, offer });
    });
  }

  /** A channel keeps ringing when one member declines; a direct call has nobody else to ring. */
  function handleRejected(data: unknown) {
    const reply = data as CallReply;
    const call = activeRef.current;
    if (!call?.outgoing || call.connectedTo || call.channelId || reply.channelId || call.peerId !== reply.calleeId) return;
    onNotice("Call declined.");
    teardown();
  }

  /** The caller of a channel call has picked who they are talking to. */
  function handleAnswered(data: unknown) {
    const signal = data as Signal & { calleeId: string };
    const incoming = incomingRef.current;
    if (incoming?.callerId === signal.fromId && sameChannel(incoming, signal)) setIncoming(null);

    const call = activeRef.current;
    if (!call || call.outgoing || call.connectedTo !== signal.fromId || !sameChannel(call, signal)) return;
    if (signal.calleeId === myId) return;
    onNotice("Someone else already answered this call.");
    teardown();
  }

  /** This person answered or declined in another tab. */
  function handleHandled(data: unknown) {
    const signal = data as Signal;
    const incoming = incomingRef.current;
    if (incoming?.callerId === signal.fromId && sameChannel(incoming, signal)) setIncoming(null);
  }

  const isFromPeer = (signal: Signal) => activeRef.current !== null && activeRef.current.connectedTo === signal.fromId;

  async function handleOffer(data: unknown) {
    const signal = data as Signal & { offer: RTCSessionDescriptionInit };
    if (!isFromPeer(signal) || activeRef.current?.outgoing) return;
    await negotiate(async () => {
      const answer = await media.answerOffer(signal.offer);
      if (answer) emitRef.current("call:answer", { targetId: signal.fromId, answer });
    });
  }

  async function handleAnswer(data: unknown) {
    const signal = data as Signal & { answer: RTCSessionDescriptionInit };
    if (isFromPeer(signal) && activeRef.current?.outgoing) await negotiate(() => media.takeAnswer(signal.answer));
  }

  async function handleCandidate(data: unknown) {
    const signal = data as Signal & { candidate: RTCIceCandidateInit };
    if (isFromPeer(signal)) await media.addCandidate(signal.candidate);
  }

  /** A channel's call:end reaches every member, so only the person on the other side may end this call. */
  function handleEnd(data: unknown) {
    const signal = data as Signal;
    const incoming = incomingRef.current;
    const call = activeRef.current;
    const endsRinging = incoming?.callerId === signal.fromId && sameChannel(incoming, signal);
    const endsActive = call !== null && sameChannel(call, signal) && (call.channelId ? call.connectedTo : call.peerId) === signal.fromId;
    if (endsActive || (endsRinging && !call)) onNotice("Call ended.");
    if (endsRinging) setIncoming(null);
    if (!endsActive) return;
    // Whoever hangs up has the call written into the chat; someone who lost their connection could not.
    if (signal.lost) hangUp();
    else teardown();
  }

  // ─── Actions ──────────────────────────────────────────────────────────────────
  /** Only one call can be starting or running; `begin` runs once the microphone is available. */
  async function start(type: CallType, begin: () => void, stillWanted?: () => boolean) {
    if (startingRef.current || activeRef.current) return;
    startingRef.current = true;
    try {
      if (await media.open(type === "video", stillWanted)) begin();
    } catch {
      onNotice("Could not access camera/microphone");
      if (stillWanted) setIncoming(null);
    } finally {
      startingRef.current = false;
    }
  }

  const callPerson = (peerId: string, peerName: string, conversationId: string, type: CallType) => start(type, () => {
    setActive({ peerId, peerName, type, conversationId, outgoing: true, connectedTo: null, answeredAt: null });
    emitRef.current("call:invite", { calleeId: peerId, conversationId, type });
  });

  const callChannel = (channelId: string, channelName: string, type: CallType) => start(type, () => {
    setActive({ peerId: null, peerName: channelName, type, channelId, outgoing: true, connectedTo: null, answeredAt: null });
    emitRef.current("call:invite", { channelId, type });
  });

  async function accept() {
    const invite = incomingRef.current;
    if (!invite) return;
    const { callerId, callerName, channelId, channelName, conversationId, type } = invite;
    await start(type, () => {
      setIncoming(null);
      setActive({ peerId: callerId, peerName: channelName ?? callerName, type, conversationId, channelId, outgoing: false, connectedTo: callerId, answeredAt: Date.now() });
      connect(callerId);
      emitRef.current("call:accepted", { callerId, conversationId, channelId });
    }, () => incomingRef.current === invite);
  }

  function reject() {
    const invite = incomingRef.current;
    if (!invite) return;
    const { callerId, conversationId, channelId, type } = invite;
    emitRef.current("call:rejected", { callerId, conversationId, channelId, callType: type });
    setIncoming(null);
  }

  return {
    incomingCall, activeCall,
    localStream: media.localStream, remoteStream: media.remoteStream, isMuted: media.isMuted, isCamOff: media.isCamOff,
    callPerson, callChannel, accept, reject, end: hangUp, toggleMute: media.toggleMute, toggleCam: media.toggleCam,
    socketHandlers: {
      "call:invite": handleInvite,
      "call:accepted": handleAccepted,
      "call:rejected": handleRejected,
      "call:answered": handleAnswered,
      "call:handled": handleHandled,
      "call:offer": handleOffer,
      "call:answer": handleAnswer,
      "call:ice-candidate": handleCandidate,
      "call:end": handleEnd,
    },
  };
}
