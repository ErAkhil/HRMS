#!/usr/bin/env node
// More checks that two API servers act as one: direct messages, private channels, calls, deactivation, limits
// under a burst, and Redis down or frozen. Same needs as two-servers.mjs. It stops and freezes the Redis container.
//
//   node scripts/load/two-servers-more.mjs --redis-container hrms-load-redis [--only calls,frozen]
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { assertCopy } from "./copy-db.mjs";
import { addressOf, apiBases, call, loadEmail, signIn, sleep } from "./http.mjs";
import { connect, waitFor } from "./sockets.mjs";

const { values } = parseArgs({
  options: {
    a: { type: "string", default: "http://localhost:3101/api/v1" },
    b: { type: "string", default: "http://localhost:3102/api/v1" },
    "redis-container": { type: "string", default: "hrms-load-redis" },
    only: { type: "string" },
  },
});
const [A, B] = apiBases(`${values.a},${values.b}`);
const REDIS = values["redis-container"];
assertCopy();

let failed = 0;
function report(name, pass, detail) {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name} — ${detail}`);
}
// A different range on each run, so an earlier run's limits don't count here.
let ipSeq = 100_000 + (Math.floor(Date.now() / 1000) % 100_000) * 50;
const nextIp = () => addressOf(ipSeq++);
const login = (base, company, person) => signIn(base, loadEmail(company, person), nextIp());
const ok = (res, what) => {
  if (res.status >= 300) throw new Error(`${what} -> ${res.status} ${res.text.slice(0, 150)}`);
  return res.json;
};
const as = (person, base, method, path, body) => call(base, method, path, { token: person.token, ip: person.ip, body });
function docker(...args) {
  const res = spawnSync("docker", args, { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`docker ${args.join(" ")}: ${res.stderr.trim()}`);
}
async function redisBack() {
  for (let i = 0; i < 40; i++) {
    const states = await Promise.all([A, B].map(async (b) => (await call(b, "GET", "/health")).json?.redis));
    if (states.every((s) => s === "ok")) return sleep(3000);
    await sleep(1000);
  }
  throw new Error("the servers did not reconnect to Redis");
}

async function messages() {
  const [ann, ben, outsider] = [await login(A, 1, 10), await login(B, 1, 11), await login(B, 1, 12)];
  const stranger = await login(B, 2, 10);
  const [annSock, benSock, outSock, strangerSock] = await Promise.all([connect(A, ann.token), connect(B, ben.token), connect(B, outsider.token), connect(B, stranger.token)]);
  try {
    const convo = ok(await as(ann, A, "POST", "/dm/conversations", { targetUserId: ben.user.id }), "conversation");
    const text = `dm ${Date.now()}`;
    const got = waitFor(benSock, "dm:new", (m) => m.content === text, 4000);
    const leaked = waitFor(outSock, "dm:new", (m) => m.content === text, 4000);
    ok(await as(ann, A, "POST", "/dm/messages", { conversationId: convo.id, content: text }), "dm");
    const read = waitFor(annSock, "dm:read", () => true, 6000);
    const received = Boolean(await got);
    ok(await as(ben, B, "PATCH", `/dm/conversations/${convo.id}/read`), "read");
    report("direct message A to B, read receipt B to A", received && Boolean(await read) && !(await leaked), `received=${received}, receipt=${Boolean(await read)}, someone else got it=${Boolean(await leaked)}`);

    const channel = ok(await as(ann, A, "POST", "/collaboration/channels", { name: `private-${Date.now()}`, isPrivate: true }), "channel");
    ok(await as(ann, A, "POST", `/collaboration/channels/${channel.id}/participants`, { userId: ben.user.id }), "add member");
    const secret = `private ${Date.now()}`;
    const [member, other, company] = [benSock, outSock, strangerSock].map((s) => waitFor(s, "message:new", (m) => m.content === secret, 4000));
    ok(await as(ann, A, "POST", "/collaboration/messages", { channelId: channel.id, content: secret }), "private message");
    report("private channel reaches only its member on B", Boolean(await member) && !(await other) && !(await company), `member=${Boolean(await member)}, colleague outside it=${Boolean(await other)}, other company=${Boolean(await company)}`);
  } finally {
    for (const s of [annSock, benSock, outSock, strangerSock]) s.disconnect();
  }
}

async function calls() {
  const [caller, callee, stranger] = [await login(A, 1, 13), await login(B, 1, 14), await login(B, 2, 11)];
  const [from, to, other] = await Promise.all([connect(A, caller.token), connect(B, callee.token), connect(B, stranger.token)]);
  try {
    const steps = {};
    const expectOn = async (name, socket, event, send) => {
      const heard = waitFor(socket, event, () => true, 4000);
      send();
      steps[name] = Boolean(await heard);
    };
    const [me, them] = [caller.user.id, callee.user.id];
    await expectOn("ring", to, "call:invite", () => from.emit("call:invite", { calleeId: them, type: "audio" }));
    await expectOn("accept", from, "call:accepted", () => to.emit("call:accepted", { callerId: me }));
    await expectOn("offer", to, "call:offer", () => from.emit("call:offer", { targetId: them, offer: { type: "offer", sdp: "x" } }));
    await expectOn("answer", from, "call:answer", () => to.emit("call:answer", { targetId: me, answer: { type: "answer", sdp: "x" } }));
    await expectOn("ice", to, "call:ice-candidate", () => from.emit("call:ice-candidate", { targetId: them, candidate: { candidate: "x" } }));
    await expectOn("hang up", to, "call:end", () => from.emit("call:end", { targetId: them }));
    await expectOn("decline", from, "call:rejected", () => to.emit("call:rejected", { callerId: me }));
    report("a call between A and B", Object.values(steps).every(Boolean), Object.entries(steps).map(([k, v]) => `${k}=${v}`).join(", "));
    const wrong = waitFor(other, "call:invite", () => true, 3000);
    from.emit("call:invite", { calleeId: stranger.user.id, type: "audio" });
    report("no call into another company on B", !(await wrong), `rang=${Boolean(await wrong)}`);
  } finally {
    for (const s of [from, to, other]) s.disconnect();
  }
}

async function deactivation() {
  const hr = await login(A, 5, 1);
  const person = await login(B, 5, 40);
  const socket = await connect(B, person.token);
  const dropped = new Promise((r) => socket.once("disconnect", () => r(true)));
  const before = await as(person, B, "GET", "/auth/me");
  const done = await as(hr, A, "PATCH", `/employees/${person.user.employeeId ?? "load-e-0005-40"}/deactivate`, {});
  const after = await as(person, B, "GET", "/auth/me");
  const gone = await Promise.race([dropped, sleep(4000).then(() => false)]);
  socket.disconnect();
  report("deactivated on A, shut out of B at once", before.status === 200 && done.status < 300 && after.status === 401 && gone, `before=${before.status}, deactivate=${done.status}, after=${after.status}, live connection closed=${gone}`);
}

async function burst() {
  const email = `burst-${Date.now()}@load.test`;
  const res = await Promise.all(Array.from({ length: 40 }, (_, i) => call(i % 2 ? B : A, "POST", "/auth/login", { ip: nextIp(), body: { email, password: "wrong-password" } })));
  const count = (s) => res.filter((r) => r.status === s).length;
  report("40 sign-ins at once on both servers", count(401) === 10 && count(429) === 30, `let through=${count(401)} (want 10), refused=${count(429)}, other=${res.filter((r) => r.status !== 401 && r.status !== 429).map((r) => `${r.status} ${r.text.slice(0, 80)}`).slice(0, 2).join(" | ") || "none"}`);
}

/** How the servers answer while Redis is in this state. */
async function answersWhile(label) {
  const slow = [];
  for (const [i, base] of [A, B].entries()) {
    const started = performance.now();
    const res = await call(base, "POST", "/auth/login", { ip: nextIp(), body: { email: loadEmail(4, 20 + i), password: "password123" } });
    slow.push({ what: `sign-in ${i ? "B" : "A"}`, status: res.status, ms: performance.now() - started });
    const list = res.json?.accessToken ? await call(base, "GET", "/employees?page=1", { ip: nextIp(), token: res.json.accessToken }) : { status: 0, ms: 0 };
    slow.push({ what: "list", ...list });
    const health = await call(base, "GET", "/health");
    slow.push({ what: "health", ...health });
  }
  report(`servers still answer while Redis is ${label}`, slow.every((r) => r.status === 200 && r.ms < 5000), slow.map((r) => `${r.what}=${r.status} in ${Math.round(r.ms)}ms`).join(", "));
}

async function frozen() {
  await Promise.all([login(A, 4, 30), login(B, 4, 31)]);
  docker("pause", REDIS);
  try { await answersWhile("frozen"); } finally { docker("unpause", REDIS); }
  await redisBack();
  await messages();
}

/** A sign-out made while Redis is down can't be announced, so what matters is how long the other server keeps the old access. */
async function signOutWhileDown() {
  const person = await login(A, 3, 20);
  const socket = await connect(B, person.token);
  let droppedAt = 0;
  socket.once("disconnect", () => { droppedAt = Date.now(); });
  await as(person, B, "GET", "/auth/me");
  docker("stop", "-t", "1", REDIS);
  let refusedAfter = null;
  const since = Date.now();
  try {
    await sleep(1000);
    ok(await as(person, A, "POST", "/auth/logout-all"), "logout-all");
    for (let i = 0; i < 14 && refusedAfter === null; i++) {
      if ((await as(person, B, "GET", "/auth/me")).status === 401) refusedAfter = Math.round((Date.now() - since) / 1000);
      else await sleep(3000);
    }
  } finally {
    docker("start", REDIS);
  }
  await redisBack();
  // Each server rechecks its open connections once a minute.
  for (let i = 0; i < 65 && !droppedAt; i++) await sleep(1000);
  // Read before closing it here, which fires the same event.
  const closed = droppedAt > 0;
  socket.disconnect();
  report("signed out on A while Redis is down: requests on B stop", refusedAfter !== null && refusedAfter <= 35, `refused after ${refusedAfter ?? "more than 42"}s (30s expected)`);
  report("signed out on A while Redis is down: live connection on B closes within a minute", closed, `closed=${closed}${closed ? ` after ${Math.round((droppedAt - since) / 1000)}s` : ""}`);
}

const all = { messages, calls, deactivation, burst, frozen, signOutWhileDown };
const chosen = values.only ? values.only.split(",") : Object.keys(all);
await redisBack();
for (const name of chosen) {
  try { await all[name](); } catch (err) { report(name, false, String(err instanceof Error ? err.message : err)); }
}
console.log(`\n${failed ? `${failed} failed` : "All passed"}`);
process.exit(failed ? 1 : 0);
