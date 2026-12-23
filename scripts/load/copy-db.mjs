// Talks to the test copy's database only. The owner's database lives in the same container, so every call
// names the copy explicitly and checks that it really is connected to it.
import { spawnSync } from "node:child_process";

export const CONTAINER = process.env.LOAD_DB_CONTAINER ?? "hrms-postgres";
export const COPY_DB = "hrms_test_copy";

if (process.env.LOAD_DB_NAME && process.env.LOAD_DB_NAME !== COPY_DB) {
  console.error(`Refusing: LOAD_DB_NAME is "${process.env.LOAD_DB_NAME}", but these scripts only ever touch "${COPY_DB}".`);
  process.exit(2);
}

const GUARD = `DO $$ BEGIN IF current_database() <> '${COPY_DB}' THEN RAISE EXCEPTION 'not the test copy: %', current_database(); END IF; END $$;`;

function psql(args, input) {
  const env = { ...process.env, MSYS_NO_PATHCONV: "1" };
  const res = spawnSync("docker", ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", COPY_DB, "-v", "ON_ERROR_STOP=1", ...args], {
    input, encoding: "utf8", env, maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(`psql failed (${res.status}): ${res.stderr.trim()}`);
  return res.stdout;
}

/** Aborts the process unless the copy exists and psql is connected to it. */
export function assertCopy() {
  let name;
  try {
    name = psql(["-tAc", "select current_database()"]).trim();
  } catch (err) {
    console.error(`The test copy "${COPY_DB}" is not reachable in container ${CONTAINER}. Run: bash scripts/test-copy.sh up`);
    console.error(String(err instanceof Error ? err.message : err));
    process.exit(2);
  }
  if (name !== COPY_DB) {
    console.error(`Refusing: connected to "${name}", not "${COPY_DB}".`);
    process.exit(2);
  }
}

/** Runs a script in one transaction, after the guard. */
export function runSql(sql) {
  return psql(["-q", "-1", "-f", "-"], `${GUARD}\n${sql}`);
}

/** One query; rows come back as arrays of strings. */
export function query(sql) {
  const out = psql(["-q", "-tA", "-F", "\t", "-f", "-"], `${GUARD}\n${sql}`);
  return out.split(/\r?\n/).filter(Boolean).map((line) => line.split("\t"));
}
