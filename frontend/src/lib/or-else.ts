import { unstable_rethrow } from "next/navigation";

/**
 * For `.catch()` on server pages: shows `value` when the data can't be loaded, but lets redirects through.
 * The API client signs out an expired session by throwing a redirect, which a plain catch would hide.
 */
export function orElse<T>(value: T) {
  return (err: unknown): T => {
    unstable_rethrow(err);
    return value;
  };
}
