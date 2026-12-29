import { PrismaClient, type Plan } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { expected, GLOBAL_TABLES, ORG_TABLES, type TableSpec } from "./coverage-tables";

// Row counts per company for every table, flagging tables that are empty although the company's plan has the feature.
// Read-only: the session refuses writes. Usage: DATABASE_URL=... npx tsx prisma/demo/coverage.ts

type Company = { id: string; name: string; plan: Plan };
type Counts = Map<string, number> | string;

const short = (name: string) => name.split(/\s+/)[0].slice(0, 10);

async function countByOrg(db: PrismaClient, spec: TableSpec): Promise<Counts> {
  const sql = `SELECT ${spec.org} AS org, count(*)::int AS n FROM "${spec.table}" t ${spec.join ?? ""} ${spec.where ? `WHERE ${spec.where}` : ""} GROUP BY 1`;
  try {
    const rows = await db.$queryRawUnsafe<{ org: string | null; n: number }[]>(sql);
    return new Map(rows.map((r) => [r.org ?? "", Number(r.n)]));
  } catch (err: unknown) {
    return err instanceof Error ? err.message.split("\n").at(-1) ?? "query failed" : "query failed";
  }
}

async function countAll(db: PrismaClient, table: string): Promise<string> {
  try {
    const [row] = await db.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${table}"`);
    return String(Number(row?.n ?? 0));
  } catch {
    return "missing";
  }
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL");
  const target = new URL(url);
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, options: "-c default_transaction_read_only=on" }) });
  try {
    const companies = await db.$queryRawUnsafe<Company[]>(`SELECT id, name, plan::text AS plan FROM organizations ORDER BY "createdAt", id`);
    console.log(`Coverage on ${target.hostname}${target.pathname}, ${companies.length} companies\n`);
    console.log(companies.map((c, i) => `  [${i + 1}] ${c.name} (${c.plan})`).join("\n") + "\n");

    const name = (s: TableSpec) => s.label ?? s.table;
    const width = Math.max(...ORG_TABLES.map((s) => name(s).length)) + 2;
    const header = "table".padEnd(width) + "plan      " + companies.map((c, i) => `${i + 1}:${short(c.name)}`.padStart(13)).join("");
    console.log(header);
    console.log("-".repeat(header.length));

    const empty = new Map<string, string[]>(companies.map((c) => [c.id, []]));
    const failed: string[] = [];
    for (const spec of ORG_TABLES) {
      const counts = await countByOrg(db, spec);
      if (typeof counts === "string") {
        failed.push(`${name(spec)}: ${counts}`);
        continue;
      }
      const cells = companies.map((c) => {
        const n = counts.get(c.id) ?? 0;
        const flag = n === 0 && expected(spec, c.plan);
        if (flag) empty.get(c.id)?.push(name(spec));
        return `${flag ? "!" : ""}${n}`.padStart(13);
      });
      console.log(name(spec).padEnd(width) + (spec.plan ?? "-").padEnd(10) + cells.join(""));
    }
    console.log(`\n"!" = empty although the company's plan includes the feature; plan "-" = fine to leave empty.`);

    console.log("\nGLOBAL TABLES");
    for (const table of GLOBAL_TABLES) console.log(`  ${table.padEnd(width)}${await countAll(db, table)}`);

    if (failed.length) {
      console.log("\nCOULD NOT COUNT (table missing or schema differs)");
      for (const f of failed) console.log(`  ${f}`);
    }

    console.log("\nEMPTY BUT EXPECTED");
    for (const c of companies) {
      const list = empty.get(c.id) ?? [];
      console.log(`  ${c.name} (${c.plan}): ${list.length ? `${list.length} tables: ${list.join(", ")}` : "none"}`);
    }
  } finally {
    await db.$disconnect();
  }
}

main()
  .catch((err: unknown) => console.error(err instanceof Error ? err.stack ?? err.message : err))
  .finally(() => process.exit(0));
