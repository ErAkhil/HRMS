"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { getMyAttendanceDay } from "@/lib/actions/attendance";
import { runAction } from "@/lib/run-action";
import { acknowledgeIdleNotice, checkIdleStretch, sendIdleHeartbeat, type IdleConfig } from "@/lib/actions/idle";
import {
  PENDING_KEY, SINCE_KEY, idleDetectorClass, idlePermission, mergePending, readPending, writePending, type PendingQuestion,
} from "./idle-detector";
import { IdleNotice } from "./idle-notice";
import { IdleQuestionModal } from "./idle-question-modal";

const BEAT_MS = 2 * 60_000;
const THRESHOLD_MS = 60_000;
// An idle start older than this is from a previous day or a long-closed laptop; heartbeat gaps cover that case.
const STALE_SINCE_MS = 12 * 3_600_000;

/** Runs on every page while the user is clocked in: asks "where were you?" after idle stretches and portal gaps. */
export function IdleWatcher({ config }: Readonly<{ config: IdleConfig }>) {
  const router = useRouter();
  const { toast, setToast } = useToast(4000);
  const [acknowledged, setAcknowledged] = useState(config.noticeAcknowledged);
  const [noticeHidden, setNoticeHidden] = useState(false);
  const [clockedIn, setClockedIn] = useState(false);
  const [working, setWorking] = useState(false);
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [pending, setPending] = useState<PendingQuestion | null>(null);
  const workingRef = useRef(false);
  const modeRef = useRef<"system" | "limited">("limited");
  const abortRef = useRef<AbortController | null>(null);

  const raise = useCallback((q: PendingQuestion) => {
    const merged = mergePending(readPending(), q);
    writePending(merged);
    setPending(merged);
  }, []);

  const clear = useCallback(() => {
    writePending(null);
    setPending(null);
  }, []);

  useEffect(() => {
    setPending(readPending());
    const onStorage = (e: StorageEvent) => {
      if (e.key === PENDING_KEY) setPending(readPending());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const tick = useCallback(async () => {
    const day = await getMyAttendanceDay().catch(() => null);
    const r = day?.record;
    const isIn = !!r?.checkIn && !r.checkOut;
    const isWorking = isIn && !r?.breakStartedAt;
    workingRef.current = isWorking;
    setClockedIn(isIn);
    setWorking(isWorking);
    if (!isIn) {
      clear();
      window.localStorage.removeItem(SINCE_KEY);
      return;
    }
    if (!isWorking) return;
    // A missed beat while offline is harmless: the next one reports the gap.
    const beat = await sendIdleHeartbeat(modeRef.current).catch(() => null);
    if (beat?.ok && beat.data) raise({ ...beat.data, source: "GAP" });
  }, [clear, raise]);

  useEffect(() => {
    if (!acknowledged) return;
    void tick();
    const id = window.setInterval(() => void tick(), BEAT_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [acknowledged, tick]);

  const onIdleChange = useCallback(async (idle: boolean) => {
    if (idle) {
      // The detector fires after a full threshold of inactivity, so the person actually left a minute earlier.
      if (!window.localStorage.getItem(SINCE_KEY)) window.localStorage.setItem(SINCE_KEY, new Date(Date.now() - THRESHOLD_MS).toISOString());
      return;
    }
    const since = window.localStorage.getItem(SINCE_KEY);
    if (!since) return;
    window.localStorage.removeItem(SINCE_KEY);
    const elapsed = Date.now() - Date.parse(since);
    if (!workingRef.current || Number.isNaN(elapsed) || elapsed > STALE_SINCE_MS || elapsed < config.idleMinutes * 60_000) return;
    const res = await checkIdleStretch(since, new Date().toISOString()).catch(() => null);
    if (res?.ok && res.data) raise({ ...res.data, source: "IDLE" });
  }, [config.idleMinutes, raise]);

  const runDetector = useCallback(async () => {
    const Detector = idleDetectorClass();
    if (!Detector || abortRef.current) return;
    const detector = new Detector();
    const controller = new AbortController();
    abortRef.current = controller;
    detector.addEventListener("change", () => void onIdleChange(detector.userState === "idle" || detector.screenState === "locked"));
    try {
      await detector.start({ threshold: THRESHOLD_MS, signal: controller.signal });
      modeRef.current = "system";
    } catch {
      abortRef.current = null;
      modeRef.current = "limited";
    }
  }, [onIdleChange]);

  useEffect(() => {
    if (!acknowledged) return;
    void idlePermission().then((state) => {
      setPermission(state);
      if (state === "granted") void runDetector();
    });
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [acknowledged, runDetector]);

  // The browser only shows the permission prompt during a click, so this must run straight from one.
  async function requestDetection() {
    const Detector = idleDetectorClass();
    if (!Detector) return;
    const state = await Detector.requestPermission().catch(() => "denied" as const);
    setPermission(state);
    if (state === "granted") await runDetector();
  }

  async function accept() {
    const ask = requestDetection();
    const outcome = await runAction(() => acknowledgeIdleNotice());
    await ask;
    if (!outcome.ok) {
      setToast(outcome.message);
      return;
    }
    setAcknowledged(true);
    router.refresh();
  }

  function answered(message: string | null) {
    clear();
    if (message) setToast(message);
    router.refresh();
  }

  return (
    <>
      {!acknowledged && !noticeHidden && <IdleNotice idleMinutes={config.idleMinutes} onAccept={accept} onDismiss={() => setNoticeHidden(true)} />}
      {acknowledged && working && permission === "prompt" && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-3 rounded-xl border border-gray-3 bg-white px-4 py-3 text-sm shadow-modal dark:border-dark-3 dark:bg-dark-2 dark:text-white">
          <span>Allow idle detection so away time is asked about accurately.</span>
          <button type="button" onClick={() => void requestDetection()} className="btn-primary">Enable</button>
        </div>
      )}
      {clockedIn && pending && <IdleQuestionModal question={pending} onDone={answered} />}
      <Toast message={toast} />
    </>
  );
}
