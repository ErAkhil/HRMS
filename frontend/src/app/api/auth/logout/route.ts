import { signOut } from "@/auth";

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
export async function POST() {
  await signOut({ redirectTo: "/login" });
}
