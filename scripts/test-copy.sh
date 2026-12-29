#!/usr/bin/env bash
# Runs the current code against a throwaway copy of the local database, so tests can write freely.
# Never touches the real database, the dev servers (3000/3001) or their build folders.
#
#   bash scripts/test-copy.sh up         API on 3101
#   bash scripts/test-copy.sh up --web   API on 3101 and a production web build on 3100
#   bash scripts/test-copy.sh e2e        all browser tests (needs "up --web"), about 11 minutes
#   bash scripts/test-copy.sh down       stop both and drop the copy
#
# API_NODE_MODULES=<folder> runs the API on another set of packages, to try an upgrade.
# TEST_COPY_DUMP=<file.dump> fills the copy from a pg_dump file (for example the demo data) instead of the local database.
# Every account in the copy has the password "password123". Emails are never sent.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && (pwd -W 2>/dev/null || pwd))"
WORK="$ROOT/.test-copy"
CONTAINER=hrms-postgres
DB=hrms_test_copy
API_PORT=3101
# TEST_COPY_WEB_PORT moves the web build when another program holds 3100.
WEB_PORT=${TEST_COPY_WEB_PORT:-3100}
mkdir -p "$WORK"

sql() { docker exec -i "$CONTAINER" psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 -tAc "$1"; }

# Processes write their own pid: Git Bash and Windows number them differently.
start() { # name, command...
  local name=$1; shift
  nohup node -e '
    const fs = require("fs"), { spawn } = require("child_process");
    const [pidFile, log, ...args] = process.argv.slice(1);
    const out = fs.openSync(log, "w");
    const child = spawn(process.execPath, args, { stdio: ["ignore", out, out], detached: true, windowsHide: true });
    fs.writeFileSync(pidFile, String(child.pid));
    child.unref();
  ' "$WORK/$name.pid" "$WORK/$name.log" "$@" >/dev/null 2>&1
}

stop() {
  local file="$WORK/$1.pid"
  [ -f "$file" ] || return 0
  node -e '
    const pid = Number(process.argv[1]);
    try { process.kill(pid); console.log("stopped", process.argv[2], pid); } catch { /* already gone */ }
  ' "$(cat "$file")" "$1"
  rm -f "$file"
}

wait_for() { # url, name
  for _ in $(seq 90); do
    curl -sf -m 3 "$1" >/dev/null && return 0
    node -e 'try { process.kill(Number(process.argv[1]), 0) } catch { process.exit(1) }' "$(cat "$WORK/$2.pid")" || break
    sleep 1
  done
  echo "$2 did not start; last log lines:"; tail -n 20 "$WORK/$2.log"; exit 1
}

down() {
  stop web; stop api
  docker exec "$CONTAINER" dropdb -U postgres --if-exists --force "$DB"
  echo "copy removed"
}

up() {
  stop web; stop api
  local source url hash
  source="$(sed -n 's/^DATABASE_URL=//p' "$ROOT/backend/.env" | tr -d '"\r')"
  case "$source" in *localhost:5433/hrms|*localhost:5433/hrms\?*|*127.0.0.1:5433/hrms|*127.0.0.1:5433/hrms\?*) ;;
    *) echo "backend/.env does not point at the local database, so nothing was started."; exit 1 ;;
  esac
  url="${source/:5433\/hrms/:5433/$DB}"

  docker exec "$CONTAINER" dropdb -U postgres --if-exists --force "$DB"
  docker exec "$CONTAINER" createdb -U postgres "$DB"
  if [ -n "${TEST_COPY_DUMP:-}" ]; then
    # The browser tests and live checks expect the demo data, which a reset local database no longer has.
    docker exec -i "$CONTAINER" pg_restore -U postgres --no-owner --no-acl -d "$DB" < "$TEST_COPY_DUMP"
  else
    docker exec "$CONTAINER" sh -c "pg_dump -U postgres -Fc hrms | pg_restore -U postgres --no-owner -d $DB"
  fi
  # The code may be ahead of the local database.
  (cd "$ROOT/backend" && DATABASE_URL="$url" DIRECT_URL="$url" npx prisma db push ${TEST_COPY_PUSH_ARGS:-})
  hash="$(cd "$ROOT/backend" && node -p 'require("bcryptjs").hashSync("password123", 10)')"
  sql "update users set \"passwordHash\" = '$hash', \"mustChangePassword\" = false" >/dev/null

  rm -rf "$WORK/api"
  local build="$ROOT/backend"
  if [ -n "${API_NODE_MODULES:-}" ]; then
    # Other packages than the installed ones: compile next to them, so the types match.
    build="$(dirname "$API_NODE_MODULES")"
    rm -rf "$build/src" "$build/prisma"
    cp -r "$ROOT/backend/src" "$ROOT/backend/prisma" "$build/"
    (cd "$build" && npx prisma generate >/dev/null)
  fi
  (cd "$build" && npx tsc -p tsconfig.build.json --outDir "$WORK/api" --incremental false)
  # A package.json in a parent folder may say "module"; the compiled API is CommonJS.
  echo '{"type":"commonjs"}' > "$WORK/api/package.json"
  (cd "$ROOT/backend" && export DATABASE_URL="$url" DIRECT_URL="$url" PORT=$API_PORT SMTP_HOST="" \
    INTERNAL_API_KEY=test-copy-key CORS_ORIGIN="http://localhost:$WEB_PORT" NODE_PATH="${API_NODE_MODULES:-$ROOT/backend/node_modules}" && start api "$WORK/api/src/main.js")
  wait_for "http://localhost:$API_PORT/api/v1/health" api
  echo "api ready: http://localhost:$API_PORT/api/v1"

  [ "${1:-}" = "--web" ] || return 0
  mkdir -p "$WORK/web"
  # node_modules and the build cache stay between runs.
  find "$WORK/web" -mindepth 1 -maxdepth 1 ! -name node_modules ! -name .next ! -name .lock-hash -exec rm -rf {} +
  (cd "$ROOT/frontend" && tar cf - --exclude=./node_modules --exclude=./.next --exclude=./e2e/.results --exclude=./e2e/.report --exclude=./e2e/.auth .) | tar xf - -C "$WORK/web"
  cd "$WORK/web"
  local lock; lock="$(git hash-object package-lock.json)"
  if [ "$(cat .lock-hash 2>/dev/null)" != "$lock" ]; then
    npm ci --no-fund --no-audit
    echo "$lock" > .lock-hash
  fi
  export INTERNAL_API_KEY=test-copy-key API_URL="http://localhost:$API_PORT/api/v1" NEXT_PUBLIC_API_URL="http://localhost:$API_PORT/api/v1" \
    NEXT_PUBLIC_WS_URL="http://localhost:$API_PORT" NEXTAUTH_URL="http://localhost:$WEB_PORT" AUTH_URL="http://localhost:$WEB_PORT" \
    NEXT_PUBLIC_APP_URL="http://localhost:$WEB_PORT" AUTH_TRUST_HOST=true NODE_ENV=production
  npx next build > "$WORK/build.log" 2>&1 || { tail -n 40 "$WORK/build.log"; exit 1; }
  start web node_modules/next/dist/bin/next start -p "$WEB_PORT"
  wait_for "http://localhost:$WEB_PORT/login" web
  echo "web ready: http://localhost:$WEB_PORT"
}

e2e() {
  cd "$WORK/web"
  export E2E_BASE_URL="http://localhost:$WEB_PORT" E2E_API_URL="http://localhost:$API_PORT/api/v1" E2E_PASSWORD=password123 E2E_API_LOG="$WORK/api.log"
  E2E_SUPER_ADMIN_EMAIL="$(sql "select email from users where role = 'SUPER_ADMIN' order by email limit 1")"
  E2E_MANAGER_EMAIL="$(sql "select email from users where email like 'james.williams@%' limit 1")"
  E2E_EMPLOYEE_EMAIL="$(sql "select email from users where email like 'sarah.mitchell@%' limit 1")"
  export E2E_SUPER_ADMIN_EMAIL E2E_MANAGER_EMAIL E2E_EMPLOYEE_EMAIL
  local run="node node_modules/@playwright/test/cli.js test --reporter=list" failed=0 pids="" role
  # Flows change data, so they run first and alone; the read-only page checks then run one role per process.
  $run --output e2e/.r_flows auth.spec flows.spec new-features.spec calls.spec dialogs.spec pending-features.spec responsive.spec password.spec paging-employees.spec paging-leave.spec paging-claims.spec paging-recruitment-meetings.spec chat-history.spec manager-assignment.spec employee-import.spec get-started.spec signup.spec invitations.spec careers-intro.spec plan-seats.spec bug-hunt.spec > "$WORK/e2e-flows.log" 2>&1 || failed=1
  for role in SUPER_ADMIN MANAGER EMPLOYEE; do
    $run --output "e2e/.r_$role" --project=chromium --no-deps pages.spec -g "$role pages" > "$WORK/e2e-$role.log" 2>&1 &
    pids="$pids $!"
  done
  for role in $pids; do wait "$role" || failed=1; done
  for role in flows SUPER_ADMIN MANAGER EMPLOYEE; do
    echo "== $role"; grep -E "^ +[0-9]+ (passed|failed|skipped|flaky|did not run)|^ +(x|✘) " "$WORK/e2e-$role.log" || tail -n 20 "$WORK/e2e-$role.log"
  done
  return $failed
}

case "${1:-}" in
  up) up "${2:-}" ;;
  e2e) e2e ;;
  down) down ;;
  *) sed -n '2,11p' "$0"; exit 1 ;;
esac
