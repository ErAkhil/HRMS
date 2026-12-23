#!/usr/bin/env node
// Everyone signs in at once, as at 9 in the morning: how long do they wait, and does it hold up people already in?
// Needs seed-load.mjs first.   node scripts/load/sign-in-rush.mjs [--base http://localhost:3101/api/v1] [--people 100]
import { parseArgs } from "node:util";
import { addressOf, apiBases, call, loadEmail, signIn, sleep } from "./http.mjs";

const { values } = parseArgs({ options: { base: { type: "string", default: "http://localhost:3101/api/v1" }, people: { type: "string", default: "100" } } });
const bases = apiBases(values.base);
const COUNT = Number(values.people);
const seed = 200_000 + (Math.floor(Date.now() / 1000) % 100_000) * 50;
const inside = await signIn(bases[0], loadEmail(1, 1), addressOf(seed));
const me = async () => (await call(bases[0], "GET", "/auth/me", { token: inside.token, ip: inside.ip })).ms;
const show = (name, list) => {
  const s = [...list].sort((a, b) => a - b);
  console.log(`${name.padEnd(34)} middle ${Math.round(s[s.length >> 1])} ms, slowest ${Math.round(s.at(-1))} ms`);
};

const quiet = [];
for (let i = 0; i < 15; i++) quiet.push(await me());

const during = [];
let busy = true;
const watcher = (async () => { while (busy) { during.push(await me()); await sleep(100); } })();
const started = performance.now();
const rush = await Promise.all(Array.from({ length: COUNT }, (_, i) =>
  call(bases[i % bases.length], "POST", "/auth/login", { ip: addressOf(seed + 1 + i), body: { email: loadEmail((i % 900) + 2, (i % 45) + 5), password: "password123" } })));
const seconds = (performance.now() - started) / 1000;
busy = false;
await watcher;

show("already signed in, before the rush", quiet);
show("already signed in, during the rush", during);
show("signing in", rush.map((r) => r.ms));
const failed = rush.filter((r) => r.status !== 200).length;
console.log(`${COUNT} sign-ins in ${seconds.toFixed(1)}s = ${(COUNT / seconds).toFixed(1)} a second, ${failed} failed`);
process.exit(failed ? 1 : 0);
