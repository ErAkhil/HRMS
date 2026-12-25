import { redirect } from "next/navigation";
import { clientAddressHeaders } from "@/lib/client-address";
import { getSession } from "@/lib/session";

const BASE = process.env.API_URL ?? "http://localhost:3001/api/v1";
// A hung API must not leave a page or a save spinning forever.
const TIMEOUT_MS = Number(process.env.API_TIMEOUT_MS ?? 30_000);

/** A refusal from the API. `code` names specific denials (SEAT_LIMIT, PLAN_REQUIRED) so pages don't parse wording. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "ApiError";
  }
}

type ApiRequestOptions = {
  cache?: RequestCache;
  revalidate?: number;
  tags?: string[];
};

async function getAccessToken(): Promise<string> {
  const session = await getSession();
  if (!session?.accessToken) throw new Error("Not authenticated");
  return session.accessToken;
}

async function apiRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  options?: ApiRequestOptions,
): Promise<T> {
  const token = await getAccessToken();

  const requestInit: RequestInit & {
    next?: { revalidate?: number; tags?: string[] };
  } = {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(await clientAddressHeaders()),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: options?.cache ?? "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  };

  const hasRevalidate = typeof options?.revalidate === "number";
  if (hasRevalidate || options?.tags) {
    requestInit.next = {
      ...(hasRevalidate ? { revalidate: options.revalidate } : {}),
      ...(options.tags ? { tags: options.tags } : {}),
    };
  }

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, requestInit);
  } catch (e) {
    // Only network failures and timeouts; Next.js signals its own control flow with errors too.
    const name = e instanceof Error ? e.name : "";
    if (name !== "TypeError" && name !== "TimeoutError" && name !== "AbortError") throw e;
    throw new ApiError("The server is not answering. Check your connection and try again.", 503, "UNREACHABLE");
  }

  // The backend revoked this session (password change, "sign out everywhere", deactivation).
  if (res.status === 401) redirect("/api/auth/logout");

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    const err = await res.json().catch(() => null) as { message?: string | string[]; error?: string; code?: string } | null;
    if (err?.message) {
      message = Array.isArray(err.message) ? err.message[0] : err.message;
    } else if (typeof err?.error === "string" && err.error.length > 0) {
      message = err.error;
    }
    throw new ApiError(message, res.status, typeof err?.code === "string" ? err.code : undefined);
  }

  // Endpoints that return nothing answer 200 with an empty body, not 204.
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const api = {
  get: <T>(path: string, options?: ApiRequestOptions) => apiRequest<T>("GET", path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: ApiRequestOptions) => apiRequest<T>("POST", path, body, options),
  patch: <T>(path: string, body?: unknown, options?: ApiRequestOptions) => apiRequest<T>("PATCH", path, body, options),
  put: <T>(path: string, body?: unknown, options?: ApiRequestOptions) => apiRequest<T>("PUT", path, body, options),
  delete: <T>(path: string, options?: ApiRequestOptions) => apiRequest<T>("DELETE", path, undefined, options),
};
