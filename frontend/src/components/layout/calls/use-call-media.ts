import { useEffect, useRef, useState } from "react";

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }],
};

/** The camera, microphone and peer connection of the one call a person can be in. */
export function useCallMedia() {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCamOff, setIsCamOff] = useState(false);
  const localRef = useRef<MediaStream | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const waitingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  /** Asks for the devices. `stillWanted` is checked once the person has answered the browser's question. */
  async function open(video: boolean, stillWanted: () => boolean = () => true) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video });
    if (!mountedRef.current || !stillWanted()) {
      stream.getTracks().forEach((t) => t.stop());
      return false;
    }
    localRef.current = stream;
    setLocalStream(stream);
    return true;
  }

  function connect(onCandidate: (candidate: RTCIceCandidateInit) => void, onLost: () => void) {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    peerRef.current = pc;
    waitingCandidatesRef.current = [];
    pc.onicecandidate = (e) => { if (e.candidate) onCandidate(e.candidate.toJSON()); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === "failed" && peerRef.current === pc) onLost(); };
    pc.ontrack = (e) => setRemoteStream(e.streams[0]);
    const stream = localRef.current;
    stream?.getTracks().forEach((t) => pc.addTrack(t, stream));
  }

  function close() {
    peerRef.current?.close();
    peerRef.current = null;
    waitingCandidatesRef.current = [];
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setIsMuted(false);
    setIsCamOff(false);
  }

  async function setRemote(pc: RTCPeerConnection, description: RTCSessionDescriptionInit) {
    await pc.setRemoteDescription(description);
    const waiting = waitingCandidatesRef.current;
    waitingCandidatesRef.current = [];
    await Promise.all(waiting.map((c) => pc.addIceCandidate(c).catch(() => null)));
  }

  /** Returns null when the call ended meanwhile; a failure on a call that is still open is thrown. */
  async function whileOpen<T>(work: (pc: RTCPeerConnection) => Promise<T>): Promise<T | null> {
    const pc = peerRef.current;
    if (!pc) return null;
    try {
      const result = await work(pc);
      return peerRef.current === pc ? result : null;
    } catch (err) {
      if (peerRef.current !== pc) return null;
      throw err;
    }
  }

  const createOffer = () => whileOpen(async (pc) => {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    return offer;
  });

  const answerOffer = (offer: RTCSessionDescriptionInit) => whileOpen(async (pc) => {
    if (pc.remoteDescription) return null;
    await setRemote(pc, offer);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    return answer;
  });

  const takeAnswer = (answer: RTCSessionDescriptionInit) => whileOpen(async (pc) => {
    if (pc.signalingState === "have-local-offer") await setRemote(pc, answer);
  });

  async function addCandidate(candidate: RTCIceCandidateInit) {
    const pc = peerRef.current;
    if (!pc?.remoteDescription) {
      waitingCandidatesRef.current.push(candidate);
      return;
    }
    await pc.addIceCandidate(candidate).catch(() => null);
  }

  function toggleMute() {
    localRef.current?.getAudioTracks().forEach((t) => { t.enabled = !t.enabled; });
    setIsMuted((v) => !v);
  }

  function toggleCam() {
    localRef.current?.getVideoTracks().forEach((t) => { t.enabled = !t.enabled; });
    setIsCamOff((v) => !v);
  }

  return {
    localStream, remoteStream, isMuted, isCamOff,
    open, connect, close, createOffer, answerOffer, takeAnswer, addCandidate, toggleMute, toggleCam,
  };
}
