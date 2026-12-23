// Uses the full auth instance (with the jwt refresh callback) so an expired backend access
// token is refreshed here and the rotated session cookie is written on the response.
// Server Components and server actions can't set cookies, so without this every request
// after expiry re-refreshes and quickly hits the /auth/refresh rate limit.
import { auth } from "./auth";
import { checkRouteAccess } from "./lib/route-access";
import { LANDING_PARAM } from "./lib/callback-path";

const PUBLIC_PATHS = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/invite",
  "/features",
  "/pricing",
  "/changelog",
  "/roadmap",
  "/about",
  "/blog",
  "/careers",
  "/contact",
  "/privacy",
  "/terms",
  "/cookies",
  "/gdpr",
  "/api/contact",
];

export default auth((req) => {
  const { pathname } = req.nextUrl;

  if (
    pathname === "/" ||
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  ) {
    return;
  }

  const isApi = pathname.startsWith("/api/");

  if (!req.auth) {
    // fetch() callers need a status they can act on, not a 302 to an HTML login page.
    if (isApi) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", `${pathname}${req.nextUrl.search}`);
    return Response.redirect(loginUrl);
  }

  const mustChange = req.auth.user?.mustChangePassword === true;
  if (mustChange && pathname !== "/change-password") {
    if (isApi) return Response.json({ error: "Password change required" }, { status: 403 });
    return Response.redirect(new URL("/change-password", req.url));
  }
  if (!mustChange && pathname === "/change-password") {
    return Response.redirect(new URL("/dashboard", req.url));
  }

  if (pathname === "/dashboard" && req.nextUrl.searchParams.has(LANDING_PARAM)) {
    const role = req.auth.user?.role;
    const home = role === "SUPER_ADMIN" || role === "HR_ADMIN" ? "/dashboard/hr" : "/dashboard";
    return Response.redirect(new URL(home, req.url));
  }

  const access = checkRouteAccess(pathname, req.auth.user?.role, req.auth.user?.plan);
  if (access === "forbidden") return Response.redirect(new URL("/dashboard?denied=1", req.url));
  if (access === "upgrade") return Response.redirect(new URL("/upgrade", req.url));
});

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|images|fonts|js).*)"],
};