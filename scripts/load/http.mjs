// Shared HTTP helpers for the load scripts. Built-in fetch only.

export const KEY = process.env.INTERNAL_API_KEY ?? "test-copy-key";
export const PASSWORD = process.env.LOAD_PASSWORD ?? "password123";

/** The owner's servers. The scripts never send a request to them. */
const OWNER_PORTS = new Set(["3000", "3001"]);

export function apiBases(list) {
  const bases = list.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
  for (const base of bases) {
    const url = new URL(base);
    if (OWNER_PORTS.has(url.port)) {
      console.error(`Refusing ${base}: ports 3000 and 3001 are the owner's servers. Use the test copy (3101) or a second copy API.`);
      process.exit(2);
    }
  }
  if (bases.length === 0) {
    console.error("Give at least one API base, e.g. --base http://localhost:3101/api/v1");
    process.exit(1);
  }
  return bases;
}

/** A private address of its own for simulated person n, so sign-in limits count per person as they would in real life. */
export const addressOf = (n) => `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;

export async function call(base, method, path, { token, body, ip } = {}) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  if (ip) Object.assign(headers, { "x-client-ip": ip, "x-internal-key": KEY });
  const started = performance.now();
  let status = 0;
  let text = "";
  try {
    const res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    status = res.status;
    text = await res.text();
  } catch (err) {
    text = String(err instanceof Error ? err.message : err);
  }
  const ms = performance.now() - started;
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status, ms, json, text };
}

export async function signIn(base, email, ip) {
  const res = await call(base, "POST", "/auth/login", { body: { email, password: PASSWORD }, ip });
  if (res.status !== 200) throw new Error(`sign-in ${email} -> ${res.status} ${res.text.slice(0, 200)}`);
  return { token: res.json.accessToken, user: res.json.user, ip };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const pad = (n, width) => String(n).padStart(width, "0");
export const loadEmail = (company, person) => `u${pad(person, 2)}@load-${pad(company, 4)}.test`;
