import { unstable_rethrow } from "next/navigation";

/** Shown when a save fails without a message the person can use: the network dropped, the API is down, the action threw. */
export const SAVE_FAILED = "Couldn't save. Check your connection and try again.";
export const LOAD_FAILED = "Couldn't load. Check your connection and try again.";

export type ActionOutcome<T> = { ok: true; data: T } | { ok: false; message: string };

type Refusal = { ok: false; error: string };

const isRefusal = (value: unknown): value is Refusal =>
  typeof value === "object" && value !== null && (value as { ok?: unknown }).ok === false && typeof (value as { error?: unknown }).error === "string";

/**
 * Calls a server action from a client component without ever throwing, so a failed save can't reach the error
 * boundary (React sends errors thrown in a transition there) and the form keeps what was typed.
 *
 * - An action that answers `{ ok: false, error }` (the `actionFailure()` pattern) gives `{ ok: false, message: error }`:
 *   the API's own message, which survives production because it is returned, not thrown.
 * - A rejection (network drop, server down, a thrown error whose text production hides) gives `{ ok: false, message }`
 *   with `fallback`.
 * - Redirects (an expired session) still go through.
 */
export async function runAction<T>(fn: () => Promise<T>, fallback: string = SAVE_FAILED): Promise<ActionOutcome<Exclude<T, Refusal>>> {
  try {
    const data = await fn();
    if (isRefusal(data)) return { ok: false, message: data.error || fallback };
    return { ok: true, data: data as Exclude<T, Refusal> };
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, message: fallback };
  }
}
