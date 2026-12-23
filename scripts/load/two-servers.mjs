#!/usr/bin/env node
// Checks that two API servers sharing one Redis and the test copy's database act as one.
// Needs seed-load.mjs first (it uses companies load-0001 to load-0005).
//
//   node scripts/load/two-servers.mjs --a http://localhost:3101/api/v1 --b http://localhost:3102/api/v1 \
//     --redis-container hrms-load-redis --job-minutes 16
//
// (e) installs a trigger on job_locks in the test copy that logs every job start, waits --job-minutes,
// then removes it. --job-minutes 0 skips (e); leaving out --redis-container skips (f).
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { assertCopy, query, runSql } from "./copy-db.mjs";
import { addressOf, apiBases, call, loadEmail, signIn, sleep } from "./http.mjs";
import { connect, waitFor } from "./sockets.mjs";

const { values } = parseArgs({
  options: {
    a: { type: "string", default: "http://localhost:3101/api/v1" },
    b: { type: "string", default: "http://localhost:3102/api/v1" },
    "redis-container": { type: "string" },
    "job-minutes": { type: "string", default: "16" },
  },
});
const [A, B] = apiBases(`${values.a},${values.b}`);
if (!B || A === B) {
  console.error("Give two different servers with --a and --b.");
  process.exit(1);
}
const JOB_MINUTES = Number(values["job-minutes"]);

assertCopy();

const results = [];
function report(name, pass, detail) {
  results.push({ name, pass });
  console.log(`${pass === null ? "SKIP" : pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

let ipSeq = 60_000;
const nextIp = () => addressOf(ipSeq++);
const login = (base, company, person) => signIn(base, loadEmail(company, person), nextIp());

// ── (a) a chat message sent through A reaches a person connected to B ──────
async function checkChat(label) {
  const sender = await login(A, 1, 5);
  const reader = await login(B, 1, 6);
  const socket = await connect(B, reader.token);
  try {
    const channel = await call(A, "POST", "/collaboration/channels", { token: sender.token, ip: sender.ip, body: { name: `load-chat-${Date.now()}`, isPrivate: false } });
    if (channel.status !== 201 && channel.status !== 200) return report(`(a) chat across servers${label}`, false, `creating a channel on A -> ${channel.status} ${channel.text.slice(0, 120)}`);
    const content = `hello from A ${Date.now()}`;
    const heard = waitFor(socket, "message:new", (m) => m?.content === content, 5000);
    const sent = await call(A, "POST", "/collaboration/messages", { token: sender.token, ip: sender.ip, body: { channelId: channel.json.id, content } });
    if (sent.status !== 201 && sent.status !== 200) return report(`(a) chat across servers${label}`, false, `sending on A -> ${sent.status}`);
    report(`(a) chat across servers${label}`, Boolean(await heard), "message:new sent via A, listened for on B");
  } finally {
    socket.disconnect();
  }
}

// ── (b) signing out everywhere on A rejects the old token on B at once ─────
async function checkSignOut(label) {
  const person = await login(A, 3, 5);
  const socket = await connect(B, person.token);
  const dropped = new Promise((resolve) => socket.once("disconnect", () => resolve(true)));
  const before = await call(B, "GET", "/auth/me", { token: person.token, ip: person.ip });
  const out = await call(A, "POST", "/auth/logout-all", { token: person.token, ip: person.ip });
  const after = await call(B, "GET", "/auth/me", { token: person.token, ip: person.ip });
  const fresh = out.json?.accessToken ? await call(B, "GET", "/auth/me", { token: out.json.accessToken, ip: person.ip }) : { status: 0 };
  const socketGone = await Promise.race([dropped, sleep(5000).then(() => false)]);
  socket.disconnect();
  const pass = before.status === 200 && out.status === 200 && after.status === 401 && fresh.status === 200 && socketGone;
  report(`(b) sign-out across servers${label}`, pass,
    `B before=${before.status}, logout-all on A=${out.status}, old token on B=${after.status} (want 401), new token on B=${fresh.status}, B's socket dropped=${socketGone}`);
}

// ── (c) the sign-in limit (10 a minute per account) counts hits on both servers together ──
async function checkSharedLimit() {
  const email = `nobody-${Date.now()}@load.test`;
  const statuses = [];
  for (let i = 0; i < 14; i++) {
    const res = await call(i % 2 ? B : A, "POST", "/auth/login", { body: { email, password: "wrong-password" }, ip: nextIp() });
    statuses.push(res.status);
  }
  const firstTen = statuses.slice(0, 10);
  const pass = firstTen.every((s) => s === 401) && statuses.slice(10).every((s) => s === 429);
  report("(c) shared rate limit", pass, `14 sign-ins alternating A/B: ${statuses.join(" ")} (want ten 401 then 429)`);
}

// ── (d) a plan change on A is enforced on B at once (B caches plans for a minute) ──
async function checkPlan(superEmail) {
  const admin = await signIn(A, superEmail, nextIp());
  const person = await login(B, 2, 5);
  const orgId = person.user.orgId;
  const setPlan = (plan) => call(A, "PATCH", "/organizations/plan", { token: admin.token, ip: admin.ip, body: { orgId, plan } });
  const meetings = () => call(B, "GET", "/meetings", { token: person.token, ip: person.ip });
  try {
    const before = await meetings();
    const changed = await setPlan("BASIC");
    const after = await meetings();
    const restored = await setPlan("PRO_MAX");
    const back = await meetings();
    const pass = before.status === 200 && changed.status === 200 && after.status === 403 && restored.status === 200 && back.status === 200;
    report("(d) plan change across servers", pass,
      `meetings on B: before=${before.status}, after downgrade on A=${after.status} (want 403), after restoring=${back.status}`);
  } finally {
    await setPlan("PRO_MAX");
  }
}

// ── (e) each scheduled job starts once ─────────────────────────────────────
const GAPS = { "activity-log-prune": 720, "attendance-day-end": 10, "lifecycle-reminders": 45, "expired-exits": 720 };

function installJobLog() {
  runSql(`
    CREATE TABLE IF NOT EXISTS load_job_log (name text, holder text, "startedAt" timestamp, at timestamp DEFAULT clock_timestamp());
    TRUNCATE load_job_log;
    CREATE OR REPLACE FUNCTION load_job_log_start() RETURNS trigger AS $$
    BEGIN
      IF TG_OP = 'INSERT' OR OLD."startedAt" IS DISTINCT FROM NEW."startedAt" THEN
        INSERT INTO load_job_log (name, holder, "startedAt") VALUES (NEW.name, NEW.holder, NEW."startedAt");
      END IF;
      RETURN NEW;
    END $$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS load_job_log_start ON job_locks;
    CREATE TRIGGER load_job_log_start AFTER INSERT OR UPDATE ON job_locks FOR EACH ROW EXECUTE FUNCTION load_job_log_start();`);
}

function removeJobLog() {
  runSql(`DROP TRIGGER IF EXISTS load_job_log_start ON job_locks; DROP FUNCTION IF EXISTS load_job_log_start(); DROP TABLE IF EXISTS load_job_log;`);
}

function checkJobs() {
  const rows = query(`SELECT name, holder, extract(epoch FROM "startedAt") FROM load_job_log ORDER BY name, "startedAt"`);
  const byName = new Map();
  for (const [name, holder, epoch] of rows) byName.set(name, [...(byName.get(name) ?? []), { holder, at: Number(epoch) }]);
  const problems = [];
  for (const [name, starts] of byName) {
    const gap = (GAPS[name] ?? 1) * 60;
    for (let i = 1; i < starts.length; i++) {
      if (starts[i].at - starts[i - 1].at < gap) problems.push(`${name} started twice ${(starts[i].at - starts[i - 1].at).toFixed(1)}s apart`);
    }
  }
  const summary = [...byName].map(([name, s]) => `${name}: ${s.length} start(s) by ${new Set(s.map((x) => x.holder.slice(0, 8))).size} server(s)`).join("; ");
  const dayEnd = byName.get("attendance-day-end")?.length ?? 0;
  report("(e) each job runs once", problems.length === 0 && dayEnd > 0,
    problems.length ? problems.join("; ") : dayEnd ? summary : `no attendance-day-end start seen in ${JOB_MINUTES} minutes (runs every 15; is RUN_JOBS=false on both?)`);
}

// ── (f) Redis stopped and started again ────────────────────────────────────
function docker(...args) {
  const res = spawnSync("docker", args, { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`docker ${args.join(" ")}: ${res.stderr.trim()}`);
  return res.stdout.trim();
}

async function redisStates() {
  return Promise.all([A, B].map(async (base) => (await call(base, "GET", "/health")).json?.redis ?? "no answer"));
}

async function checkRedisRestart(container) {
  docker("stop", container);
  try {
    await sleep(2000);
    const states = await redisStates();
    const answers = [];
    for (const [i, base] of [A, B].entries()) {
      try {
        const person = await login(base, 4, 5 + i);
        answers.push((await call(base, "GET", "/employees?page=1", { token: person.token, ip: person.ip })).status);
      } catch (err) {
        answers.push(String(err instanceof Error ? err.message : err).slice(0, 80));
      }
    }
    report("(f1) both answer while Redis is down", answers.every((s) => s === 200) && states.every((s) => s === "unreachable"),
      `health redis A/B=${states.join("/")} (want unreachable), sign-in + employees A/B=${answers.join("/")}`);
  } finally {
    docker("start", container);
  }
  let states = [];
  for (let i = 0; i < 30; i++) {
    await sleep(2000);
    states = await redisStates();
    if (states.every((s) => s === "ok")) break;
  }
  report("(f2) both reconnect to Redis", states.every((s) => s === "ok"), `health redis A/B=${states.join("/")}`);
  // The adapter and subscribers reconnect on their own; give them a moment before trusting them again.
  await sleep(5000);
  await checkChat(" after Redis restart");
  await checkSignOut(" after Redis restart");
}

// ── Run ────────────────────────────────────────────────────────────────────
const states = await redisStates();
console.log(`A=${A}  B=${B}  redis seen by A/B: ${states.join("/")}`);
if (!states.every((s) => s === "ok")) {
  console.error("Both servers must run with REDIS_URL and reach Redis (GET /health says redis: ok). Stopping.");
  process.exit(1);
}
const [[superEmail] = []] = query(`SELECT email FROM users WHERE role = 'SUPER_ADMIN' AND "isActive" ORDER BY email LIMIT 1`);
const jobsFrom = Date.now();
if (JOB_MINUTES > 0) installJobLog();

const step = async (fn, ...args) => {
  try { await fn(...args); } catch (err) { report(fn.name, false, String(err instanceof Error ? err.message : err)); }
};
try {
  await step(checkChat, "");
  await step(checkSignOut, "");
  await step(checkSharedLimit);
  if (superEmail) await step(checkPlan, superEmail);
  else report("(d) plan change across servers", false, "no active SUPER_ADMIN in the copy");
  if (values["redis-container"]) await step(checkRedisRestart, values["redis-container"]);
  else report("(f) Redis restart", null, "give --redis-container to run it");

  if (JOB_MINUTES > 0) {
    const left = jobsFrom + JOB_MINUTES * 60_000 - Date.now();
    if (left > 0) console.log(`Waiting ${Math.ceil(left / 60_000)} more minute(s) for scheduled jobs ...`);
    await sleep(Math.max(0, left));
    await step(checkJobs);
  } else {
    report("(e) each job runs once", null, "--job-minutes 0");
  }
} finally {
  if (JOB_MINUTES > 0) removeJobLog();
}

const failed = results.filter((r) => r.pass === false).length;
console.log(`\n${results.filter((r) => r.pass).length} passed, ${failed} failed, ${results.filter((r) => r.pass === null).length} skipped.`);
process.exit(failed ? 1 : 0);
