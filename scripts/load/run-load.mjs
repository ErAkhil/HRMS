#!/usr/bin/env node
// Load test against the test copy's API (or several copies sharing one database and Redis).
// Needs seed-load.mjs first. Reads only, apart from each sign-in stamping lastLoginAt.
//
//   node scripts/load/run-load.mjs --base http://localhost:3101/api/v1,http://localhost:3102/api/v1 \
//     --users 500 --duration 60 --concurrency 50
//
// Each simulated person signs in with an address of their own (x-client-ip + x-internal-key), as the web server
// would pass it on. The default limit is 120 requests a minute per session, so keep
// concurrency / users low enough that one person stays under 2 requests a second; 429s are reported separately.
import { parseArgs } from "node:util";
import { addressOf, apiBases, call, loadEmail, signIn } from "./http.mjs";

const { values } = parseArgs({
  options: {
    base: { type: "string", default: "http://localhost:3101/api/v1" },
    users: { type: "string", default: "500" },
    companies: { type: "string", default: "1000" },
    people: { type: "string", default: "50" },
    duration: { type: "string", default: "60" },
    concurrency: { type: "string", default: "50" },
    "login-concurrency": { type: "string", default: "10" },
  },
});
const bases = apiBases(values.base);
const USERS = Number(values.users);
const COMPANIES = Number(values.companies);
const PEOPLE = Number(values.people);
const DURATION_MS = Number(values.duration) * 1000;
const CONCURRENCY = Number(values.concurrency);
if (DURATION_MS > 14 * 60_000) console.warn("Access tokens last 15 minutes; a longer run will see 401s near the end.");

const today = new Date();
today.setHours(0, 0, 0, 0);
const tomorrow = new Date(today.getTime() + 86_400_000);

const EVERYONE = [
  "/auth/me",
  "/employees?page=1",
  "/employees?page=2",
  "/employees/overview",
  "/employees/departments",
  "/leave/balances",
  "/leave/requests?page=1",
  "/leave/summary",
  "/meetings?when=upcoming&page=1",
  `/meetings/count?from=${today.toISOString()}&to=${tomorrow.toISOString()}`,
  "/reimbursements?page=1",
  "/attendance/me/today",
  "/attendance/me/status",
  "/notifications",
  "/celebrations",
];
const DECIDERS = ["/leave/requests?scope=approvals&page=1", "/meetings?when=past&page=1"];

const statusName = (s) => (s === 0 ? "network/timeout" : String(s));
const routeOf = (path) => path.split("?")[0];

// ── Sign in ────────────────────────────────────────────────────────────────
const people = [];
for (let i = 0; i < USERS; i++) {
  const company = Math.floor((i * COMPANIES) / USERS) + 1;
  const person = (i % PEOPLE) + 1;
  people.push({ email: loadEmail(company, person), ip: addressOf(i + 1), base: bases[i % bases.length] });
}

console.log(`Signing in ${USERS} people across ${new Set(people.map((p) => p.email.split("@")[1])).size} companies on ${bases.join(", ")} ...`);
const sessions = [];
let failedLogins = 0;
let next = 0;
await Promise.all(Array.from({ length: Number(values["login-concurrency"]) }, async () => {
  while (next < people.length) {
    const p = people[next++];
    try {
      sessions.push(await signIn(p.base, p.email, p.ip));
    } catch (err) {
      failedLogins++;
      if (failedLogins <= 5) console.error(String(err instanceof Error ? err.message : err));
    }
  }
}));
console.log(`${sessions.length} signed in, ${failedLogins} failed.`);
if (sessions.length === 0) process.exit(1);

// ── Leak check ─────────────────────────────────────────────────────────────
// Any orgId other than the caller's, or a load-company email of another company, is a leak.
function leaks(json, text, session) {
  const found = new Set();
  const own = session.user.email.split("@")[1];
  for (const m of text.matchAll(/@(load-\d{4}\.test)/g)) if (m[1] !== own) found.add(`email of ${m[1]}`);
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      for (const [k, val] of Object.entries(v)) {
        if (k === "orgId" && typeof val === "string" && val !== session.user.orgId) found.add(`orgId ${val}`);
        walk(val);
      }
    }
  };
  walk(json);
  return [...found];
}

// ── Run ────────────────────────────────────────────────────────────────────
const latencies = new Map();
const statuses = new Map();
const perRouteErrors = new Map();
const leakReports = [];
let total = 0;
let turn = 0;
const startedAt = performance.now();
const deadline = startedAt + DURATION_MS;

async function worker() {
  while (performance.now() < deadline) {
    const n = turn++;
    const session = sessions[n % sessions.length];
    const paths = session.user.role === "EMPLOYEE" ? EVERYONE : [...EVERYONE, ...DECIDERS];
    const path = paths[Math.floor(Math.random() * paths.length)];
    const base = bases[n % bases.length];
    const res = await call(base, "GET", path, { token: session.token, ip: session.ip });
    total++;
    const route = routeOf(path);
    if (!latencies.has(route)) latencies.set(route, []);
    latencies.get(route).push(res.ms);
    statuses.set(statusName(res.status), (statuses.get(statusName(res.status)) ?? 0) + 1);
    if (res.status !== 200) {
      const key = `${route} ${statusName(res.status)}`;
      perRouteErrors.set(key, (perRouteErrors.get(key) ?? 0) + 1);
    } else {
      const found = leaks(res.json, res.text, session);
      if (found.length && leakReports.length < 20) leakReports.push(`${session.user.email} ${path}: ${found.join(", ")}`);
    }
  }
}

console.log(`Running for ${DURATION_MS / 1000}s with ${CONCURRENCY} at once ...`);
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
const seconds = (performance.now() - startedAt) / 1000;

// ── Report ─────────────────────────────────────────────────────────────────
const pct = (sorted, q) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0;
const row = (name, list) => {
  const s = [...list].sort((a, b) => a - b);
  return `${name.padEnd(28)} ${String(s.length).padStart(7)} ${pct(s, 0.5).toFixed(0).padStart(7)} ${pct(s, 0.95).toFixed(0).padStart(7)} ${pct(s, 0.99).toFixed(0).padStart(7)}`;
};
console.log(`\n${"route".padEnd(28)} ${"count".padStart(7)} ${"p50 ms".padStart(7)} ${"p95 ms".padStart(7)} ${"p99 ms".padStart(7)}`);
for (const [route, list] of [...latencies].sort()) console.log(row(route, list));
console.log(row("ALL", [...latencies.values()].flat()));
console.log(`\n${total} requests in ${seconds.toFixed(1)}s = ${(total / seconds).toFixed(1)} requests/s`);
console.log(`Per person: ${(total / sessions.length / (seconds / 60)).toFixed(1)} requests/min (the limit is 120)`);
console.log(`Statuses: ${[...statuses].map(([s, n]) => `${s}=${n}`).join("  ")}`);
if (perRouteErrors.size) {
  console.log("Errors by route:");
  for (const [key, n] of [...perRouteErrors].sort((a, b) => b[1] - a[1])) console.log(`  ${key}: ${n}`);
}
if (leakReports.length) {
  console.log(`\nFAIL: responses held another company's data:\n  ${leakReports.join("\n  ")}`);
  process.exitCode = 1;
} else {
  console.log("\nPASS: no response held another company's orgId or people.");
}
const serverErrors = [...statuses].filter(([s]) => s === "network/timeout" || Number(s) >= 500).reduce((a, [, n]) => a + n, 0);
if (serverErrors) {
  console.log(`FAIL: ${serverErrors} server errors or timeouts.`);
  process.exitCode = 1;
}
