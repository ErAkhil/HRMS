import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { loadContext, type Ctx } from "./context";
import { people } from "./people";
import { setup } from "./setup";
import { time } from "./time";
import { money } from "./money";
import { growth } from "./growth";
import { comms } from "./comms";

// Adds realistic data for every feature to the demo companies. It only adds (apart from the day-end job's automatic
// absences, which the time module replaces with real days), and a second run
// skips what is there, because every row has a fixed "demo_" id. Take a backup first all the same.
// Usage: CONFIRM_FILL=<database name> DATABASE_URL=... npx ts-node --transpile-only prisma/demo/fill.ts [module ...]

export type FillModule = { name: string; run: (ctx: Ctx) => Promise<string> };

const MODULES: FillModule[] = [people, setup, time, money, growth, comms];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL");
  const target = new URL(url);
  const dbName = target.pathname.slice(1);
  if (process.env.CONFIRM_FILL !== dbName) throw new Error(`This adds demo data to "${dbName}" on ${target.hostname}. Set CONFIRM_FILL=${dbName} to go ahead.`);
  const wanted = process.argv.slice(2);
  const unknown = wanted.filter((w) => !MODULES.some((m) => m.name === w));
  if (unknown.length) throw new Error(`Unknown module ${unknown.join(", ")}; choose from ${MODULES.map((m) => m.name).join(", ")}`);

  // A month of payslips is one transaction; over the network to a hosted database it takes longer than Prisma's 5 s default.
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }), transactionOptions: { timeout: 120_000, maxWait: 30_000 } });
  try {
    for (const m of MODULES.filter((m) => !wanted.length || wanted.includes(m.name))) {
      const started = Date.now();
      const ctx = await loadContext(db);
      const note = await m.run(ctx);
      console.log(`${m.name}: ${note} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    }
    console.log(`Done on ${target.hostname}/${dbName}.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
