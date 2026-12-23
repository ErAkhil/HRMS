const HOME = "/dashboard";

/**
 * Where to go after signing in. The value comes from the address bar, so only a page of this site is accepted:
 * anyone could send a link to our real sign-in page that ends on theirs.
 */
export function callbackPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return HOME;
  try {
    // Parsed the way a browser does, which drops tabs and reads "/\" as "//", another site.
    const base = "http://same-site.invalid";
    const url = new URL(value, base);
    const path = `${url.pathname}${url.search}${url.hash}`;
    return url.origin === base && !path.startsWith("//") ? path : HOME;
  } catch {
    return HOME;
  }
}
