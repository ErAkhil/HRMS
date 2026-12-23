# Load test and two-server checks (stage 1)

These scripts only ever touch the **test copy**: the database `hrms_test_copy` in the `hrms-postgres` container, and API servers on ports other than 3000 and 3001. `copy-db.mjs` stops with an error if psql is connected to any other database, and `http.mjs` refuses ports 3000 and 3001. Run everything from the project root in Git Bash.

| Script | What it does |
|---|---|
| `seed-load.mjs` | Adds 1,000 companies × 50 people to the copy (`load-0001` …), with departments, 5 days of attendance, leave requests, claims and meetings. Removes earlier load companies first. `--clean` only removes them |
| `run-load.mjs` | Signs in N people across the companies, sends typical reads for D seconds, and prints p50/p95/p99 per route, statuses, requests/s and a check for data from another company |
| `sign-in-rush.mjs` | Signs in many people at once and measures how long people who are already in have to wait |
| `two-servers-more.mjs` | Direct messages, private channels, calls and deactivation across servers, a burst of sign-ins, Redis frozen, and a sign-out while Redis is down. About two minutes |
| `two-servers.mjs` | Checks (a) chat across servers, (b) sign-out across servers, (c) a shared rate limit, (d) a plan change across servers, (e) each scheduled job starting only once, (f) Redis stopped and started again |

Accounts: `u01@load-0001.test` (HR admin), `u02`–`u04` (managers), `u05`–`u50` (employees), all with `password123`. Every company is on PRO_MAX.

## 1. Start the copy

The backend's `package.json` is ahead of the installed packages (`ioredis`, `@socket.io/redis-adapter`), so build the API against the packages in the scratch folder (see HANDOFF.md, "How to test"):

```bash
export API_NODE_MODULES=C:/Users/akhil/AppData/Local/Temp/claude/s/856597778542/scratchpad/nest11/node_modules
bash scripts/test-copy.sh up                 # copy database + API on 3101 (without Redis)
node scripts/load/seed-load.mjs              # about a minute; --companies 100 --people 20 for a quick try
```

## 2. Start Redis and two APIs that share it

`test-copy.sh` starts the API on 3101 without `REDIS_URL`, so stop that one and start two of your own from the same build:

```bash
docker run -d --name hrms-load-redis -p 6390:6379 redis:7-alpine

node -e 'process.kill(Number(require("fs").readFileSync(".test-copy/api.pid", "utf8")))'   # the copy's API on 3101 only

cd backend
COPY_URL="$(sed -n 's/^DATABASE_URL=//p' .env | tr -d '"\r' | sed 's#:5433/hrms#:5433/hrms_test_copy#')"
case "$COPY_URL" in *:5433/hrms_test_copy*) echo "copy: $COPY_URL" ;; *) echo "NOT the copy, stop here"; exit 1 ;; esac
start_api() {   # port
  DATABASE_URL="$COPY_URL" DIRECT_URL="$COPY_URL" PORT=$1 SMTP_HOST="" INTERNAL_API_KEY=test-copy-key \
  CORS_ORIGIN=http://localhost:3100 REDIS_URL=redis://localhost:6390 NODE_PATH="${API_NODE_MODULES:-$PWD/node_modules}" \
  nohup node ../.test-copy/api/src/main.js > ../.test-copy/api-$1.log 2>&1 &
  echo $! > ../.test-copy/api-$1.pid
}
start_api 3101
start_api 3102
cd ..
curl -s http://localhost:3101/api/v1/health; echo; curl -s http://localhost:3102/api/v1/health; echo   # both: "redis":"ok"
```

Both servers run the scheduled jobs (no `RUN_JOBS=false`), which check (e) needs.

## 3. Run the checks

```bash
node scripts/load/two-servers.mjs --a http://localhost:3101/api/v1 --b http://localhost:3102/api/v1 \
  --redis-container hrms-load-redis --job-minutes 16
```

- (e) adds a trigger and a `load_job_log` table to the copy's `job_locks`, waits `--job-minutes`, and removes them again. `attendance-day-end` runs every 15 minutes, so wait at least 16. `--job-minutes 0` skips it.
- Don't add `--rm` to the Redis container: (f) stops it and then starts it again.
- (f) runs `docker stop` and then `docker start` on the Redis container. Leave out `--redis-container` to skip it.
- `node scripts/load/two-servers-more.mjs` runs the extra checks on the same two servers; `--only calls,frozen` picks some. It deactivates `u40@load-0005.test`, so seed again before a second full run.
- It uses companies `load-0001` to `load-0004`. During (d) it moves `load-0002` to BASIC and back to PRO_MAX.

```bash
# one server
node scripts/load/run-load.mjs --base http://localhost:3101/api/v1 --users 500 --duration 60 --concurrency 50
# both, round-robin
node scripts/load/run-load.mjs --base http://localhost:3101/api/v1,http://localhost:3102/api/v1 --users 1000 --duration 120 --concurrency 100
```

Each person may send 120 requests a minute (one session's limit). The report shows the actual rate per person; if it is near 120, add `--users` or lower `--concurrency`, or the 429s measure the limit and not the server. The script exits with 1 on any 5xx, timeout or response that holds another company's data.

## 4. Clean up

```bash
node scripts/load/seed-load.mjs --clean
for p in 3101 3102; do kill "$(cat .test-copy/api-$p.pid)"; done   # from the Git Bash that started them
docker rm -f hrms-load-redis
bash scripts/test-copy.sh down
```
