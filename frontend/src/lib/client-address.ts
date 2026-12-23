import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";

/**
 * Tells the API which person a request is for. Every call comes from this server's address, so without this
 * all users would share one sign-in limit and the audit log would show the same address for everyone.
 */
export async function clientAddressHeaders(): Promise<Record<string, string>> {
  const key = process.env.INTERNAL_API_KEY;
  if (!key) return {};
  try {
    const incoming = await headers();
    // Proxies append to x-forwarded-for, so only its last entry comes from our own proxy.
    const ip = incoming.get("x-real-ip") ?? incoming.get("x-forwarded-for")?.split(",").at(-1);
    return ip ? { "x-internal-key": key, "x-client-ip": ip.trim() } : {};
  } catch (err) {
    unstable_rethrow(err);
    return {};
  }
}
