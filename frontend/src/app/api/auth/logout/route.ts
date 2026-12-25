import { getToken } from "next-auth/jwt";
import { signOut } from "@/auth";
import { clientAddressHeaders } from "@/lib/client-address";

const API = process.env.API_URL ?? "http://localhost:3001/api/v1";

// Every app response (pages and server actions) re-issues the rolling session cookie. If one of those
// responses lands after sign-out cleared the cookie, the session silently comes back. So logout first
// navigates here: committing this framework-free page settles every request the app page had in
// flight, and nothing on this page talks to the session. Only then is the POST that clears it sent.
const PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Signing out…</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;color:#475569}
button{font:inherit;padding:.6rem 1.2rem;border-radius:.6rem;border:0;background:#4f46e5;color:#fff;cursor:pointer}</style></head>
<body>
<form method="post" action="/api/auth/logout"><p>Signing you out…</p><noscript><button type="submit">Sign out</button></noscript></form>
<script>document.forms[0].submit()</script>
</body>
</html>`;

export function GET() {
  return new Response(PAGE, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// SameSite=Lax session cookies are not sent on cross-site POSTs, so another site cannot log a user out.
export async function POST(req: Request) {
  await revokeOnApi(req);
  await signOut({ redirectTo: "/login" });
}

/**
 * Ends this sign-in on the API too, so a copied refresh token stops working. The cookie's name depends on whether
 * it was set over HTTPS, so both are tried. Sign-out goes ahead whatever the API says.
 */
async function revokeOnApi(req: Request) {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) return;
  try {
    let refreshToken: unknown;
    for (const secureCookie of [true, false]) {
      refreshToken = (await getToken({ req, secret, secureCookie }))?.refreshToken;
      if (refreshToken) break;
    }
    if (typeof refreshToken !== "string" || !refreshToken) return;
    await fetch(`${API}/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await clientAddressHeaders()) },
      body: JSON.stringify({ refreshToken }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // An API that is down can't refresh the token either; the browser session is cleared below regardless.
  }
}
