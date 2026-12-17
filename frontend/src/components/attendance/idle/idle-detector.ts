/** Minimal typing for the Idle Detection API (Chrome/Edge only; not in TypeScript's DOM lib yet). */
export interface IdleDetectorLike extends EventTarget {
  readonly userState: "active" | "idle" | null;
  readonly screenState: "locked" | "unlocked" | null;
  start(options: { threshold: number; signal?: AbortSignal }): Promise<void>;
}

interface IdleDetectorConstructor {
  new (): IdleDetectorLike;
  requestPermission(): Promise<"granted" | "denied">;
}

export function idleDetectorClass(): IdleDetectorConstructor | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { IdleDetector?: IdleDetectorConstructor }).IdleDetector ?? null;
}

/** "granted" | "denied" | "prompt", or null when the browser has no Idle Detection API. */
export async function idlePermission(): Promise<PermissionState | null> {
  if (!idleDetectorClass()) return null;
  try {
    const status = await navigator.permissions.query({ name: "idle-detection" as PermissionName });
    return status.state;
  } catch {
    return "prompt";
  }
}

export type PendingQuestion = { start: string; end: string; minutes: number; source: "IDLE" | "GAP" };

export const PENDING_KEY = "hrms-idle-pending";
export const SINCE_KEY = "hrms-idle-since";

export function readPending(): PendingQuestion | null {
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<PendingQuestion>;
    return typeof v.start === "string" && typeof v.end === "string" && typeof v.minutes === "number" && (v.source === "IDLE" || v.source === "GAP")
      ? { start: v.start, end: v.end, minutes: v.minutes, source: v.source }
      : null;
  } catch {
    return null;
  }
}

/** Shared across tabs: every open tab shows the same question and clears it together. */
export function writePending(q: PendingQuestion | null) {
  if (q) window.localStorage.setItem(PENDING_KEY, JSON.stringify(q));
  else window.localStorage.removeItem(PENDING_KEY);
}

/** Two questions that touch are merged into one longer stretch instead of asking twice. */
export function mergePending(a: PendingQuestion | null, b: PendingQuestion): PendingQuestion {
  if (!a || a.source !== b.source) return b;
  const start = a.start < b.start ? a.start : b.start;
  const end = a.end > b.end ? a.end : b.end;
  return { start, end, minutes: Math.round((Date.parse(end) - Date.parse(start)) / 60_000), source: b.source };
}
