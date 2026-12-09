// Uses the full auth instance (with the jwt refresh callback) so an expired backend access
// token is refreshed here and the rotated session cookie is written on the response.
// Server Components and server actions can't set cookies, so without this every request
// after expiry re-refreshes and quickly hits the /auth/refresh rate limit.
import { auth } from "./auth";
import { checkRouteAccess } from "./lib/route-access";

const PUBLIC_PATHS = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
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
];

export default auth((req) => {
  const { pathname } = req.nextUrl;

  if (
    pathname === "/" ||
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  ) {
    return;
  }

  if (!req.auth) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return Response.redirect(loginUrl);
  }

  const mustChange = req.auth.user?.mustChangePassword === true;
  if (mustChange && pathname !== "/change-password") {
    return Response.redirect(new URL("/change-password", req.url));
  }
  if (!mustChange && pathname === "/change-password") {
    return Response.redirect(new URL("/dashboard", req.url));
  }

  const access = checkRouteAccess(pathname, req.auth.user?.role, req.auth.user?.plan);
  if (access === "forbidden") return Response.redirect(new URL("/dashboard?denied=1", req.url));
  if (access === "upgrade") return Response.redirect(new URL("/upgrade", req.url));
});

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|images|fonts|js).*)"],
};