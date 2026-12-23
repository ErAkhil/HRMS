import { unstable_rethrow } from "next/navigation";

export function toActionError(err: unknown): Error {
  if (err instanceof Error) return err;
  return new Error("Something went wrong. Please try again.");
}

/** Production hides the text of thrown errors, so actions return the message instead. Redirects still go through. */
export function actionFailure(err: unknown, fallback: string): { ok: false; error: string } {
  unstable_rethrow(err);
  return { ok: false, error: err instanceof Error ? err.message : fallback };
}
