#!/usr/bin/env bash
# Backs up a PostgreSQL database with pg_dump (custom format) and, with --verify, proves the file restores.
# Only reads the source database: every session it opens is read-only.
#
#   bash scripts/backup-db.sh [--verify] [postgres-url]
#
# The URL comes from the argument, else DIRECT_URL, else DATABASE_URL. Prisma-only options such as
# ?schema= or ?pgbouncer= are dropped. Use a direct connection, not a transaction pooler: pg_dump needs one.
#
#   BACKUP_DIR=./backups      where dumps go, as <database>-<UTC time>.dump
#   BACKUP_KEEP=14            how many dumps of this database to keep
#   BACKUP_CONTAINER=<name>   run pg_dump inside this running Postgres container (connects to its own port 5432)
#   BACKUP_PG_IMAGE=<image>   image for pg_dump when there is no local pg_dump; default postgres:<server major>-alpine
#   BACKUP_SCHEMAS="public"   only these schemas (space separated); needed for Supabase, whose own schemas don't restore
#   BACKUP_READ_ONLY=0        don't ask for read-only sessions (some poolers refuse startup options)
#
# --verify restores the dump into a new throwaway container, removed afterwards, and compares row counts of key
# tables with the source. It exits non-zero on any failure or mismatch. It never touches an existing container.
set -euo pipefail
shopt -s inherit_errexit
# Git Bash would rewrite container paths such as /tmp/backup.dump into Windows paths.
export MSYS_NO_PATHCONV=1

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
BACKUP_KEEP="${BACKUP_KEEP:-14}"
PROBE_IMAGE=postgres:17-alpine
KEY_TABLES=(organizations users employees leave_requests audit_logs)

VERIFY=0
URL=""
for arg in "$@"; do
  case "$arg" in
    --verify) VERIFY=1 ;;
    -h|--help) sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    -*) echo "Unknown option: $arg" >&2; exit 2 ;;
    *) URL="$arg" ;;
  esac
done
URL="${URL:-${DIRECT_URL:-${DATABASE_URL:-}}}"
[ -n "$URL" ] || { echo "No database: pass a URL, or set DIRECT_URL or DATABASE_URL." >&2; exit 2; }
case "$BACKUP_KEEP" in ''|*[!0-9]*|0) echo "BACKUP_KEEP must be a whole number above 0." >&2; exit 2 ;; esac

# Splits the URL so the password travels in PGPASSWORD, never on a command line.
parse() { # url, host override, port override
  node -e '
    const [raw, hostOver, portOver] = process.argv.slice(1);
    let u;
    try { u = new URL(raw); } catch { console.error("Not a valid postgres URL."); process.exit(2); }
    if (!/^postgres(ql)?:$/.test(u.protocol)) { console.error("Not a postgres URL."); process.exit(2); }
    const db = decodeURIComponent(u.pathname.slice(1));
    if (!db || /[^\w.-]/.test(db)) { console.error("The URL needs a plain database name."); process.exit(2); }
    const host = hostOver || u.hostname || "localhost";
    const port = portOver || u.port || "5432";
    const ssl = u.searchParams.get("sslmode");
    const user = u.username || "postgres";
    const clean = `postgresql://${user}@${host.includes(":") ? `[${host}]` : host}:${port}/${encodeURIComponent(db)}${ssl ? `?sslmode=${encodeURIComponent(ssl)}` : ""}`;
    process.stdout.write([clean, decodeURIComponent(u.password), db, u.hostname].join("\n"));
  ' "$@"
}

if [ -n "${BACKUP_CONTAINER:-}" ]; then
  MODE=container
  parsed="$(parse "$URL" 127.0.0.1 5432)"
elif command -v pg_dump >/dev/null 2>&1; then
  MODE=local
  parsed="$(parse "$URL")"
else
  MODE=docker
  parsed="$(parse "$URL")"
  host="$(sed -n 4p <<<"$parsed")"
  # Inside a container, "localhost" is the container itself.
  case "$host" in localhost|127.0.0.1|::1) parsed="$(parse "$URL" host.docker.internal)" ;; esac
fi
SOURCE="$(sed -n 1p <<<"$parsed")"
PGPASSWORD="$(sed -n 2p <<<"$parsed")"
DB_NAME="$(sed -n 3p <<<"$parsed")"
export PGPASSWORD
if [ "${BACKUP_READ_ONLY:-1}" != 0 ]; then export PGOPTIONS="-c default_transaction_read_only=on"; else unset PGOPTIONS; fi

IMAGE=""
client() { # program, args...
  case "$MODE" in
    local) "$@" ;;
    container) docker exec -i -e PGPASSWORD -e PGOPTIONS "$BACKUP_CONTAINER" "$@" ;;
    docker) docker run --rm -i --add-host=host.docker.internal:host-gateway -e PGPASSWORD -e PGOPTIONS "${IMAGE:-$PROBE_IMAGE}" "$@" ;;
  esac
}

query() { client psql "$SOURCE" -X -v ON_ERROR_STOP=1 -tAc "$1" | tr -d '\r'; }

server_num="$(query "show server_version_num")"
MAJOR=$((server_num / 10000))
if [ "$MODE" = docker ]; then IMAGE="${BACKUP_PG_IMAGE:-postgres:${MAJOR}-alpine}"; fi
echo "Source: $DB_NAME on PostgreSQL $MAJOR (pg_dump via $MODE${IMAGE:+, $IMAGE})"

schema_args=()
for s in ${BACKUP_SCHEMAS:-}; do schema_args+=(-n "$s"); done

counts() { # prints "table count" lines from the source
  local t n
  for t in "${KEY_TABLES[@]}"; do
    n="$(query "select count(*) from public.\"$t\"")"
    echo "$t $n"
  done
}

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$BACKUP_DIR/$DB_NAME-$STAMP.dump"
PARTIAL="$FILE.partial"
CHECK=""
cleanup() {
  rm -f "$PARTIAL"
  if [ -n "$CHECK" ]; then docker rm -f "$CHECK" >/dev/null 2>&1 || true; fi
}
trap cleanup EXIT

[ "$VERIFY" = 1 ] && before="$(counts)"
client pg_dump "$SOURCE" -Fc --no-owner --no-acl "${schema_args[@]}" >"$PARTIAL"
[ "$VERIFY" = 1 ] && after="$(counts)"
[ -s "$PARTIAL" ] || { echo "pg_dump wrote nothing." >&2; exit 1; }
# Reading the table of contents catches a cut-off or corrupt file even without --verify.
client pg_restore --list <"$PARTIAL" >/dev/null
mv "$PARTIAL" "$FILE"
echo "Backup: $FILE ($(wc -c <"$FILE" | tr -d ' ') bytes)"

# Names sort by time, so the oldest come first.
mapfile -t old < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name "$DB_NAME-[0-9]*Z.dump" | sort | head -n "-$BACKUP_KEEP")
for f in "${old[@]}"; do rm -f "$f" && echo "Removed old backup: $f"; done

[ "$VERIFY" = 1 ] || exit 0

RESTORE_IMAGE="${BACKUP_PG_IMAGE:-postgres:${MAJOR}-alpine}"
name="hrms-backup-verify-$STAMP-$$"
if docker container inspect "$name" >/dev/null 2>&1; then echo "A container named $name already exists; not touching it." >&2; exit 1; fi
# No published port: everything runs through docker exec, so nothing outside can reach it.
docker run -d --name "$name" -e POSTGRES_PASSWORD=verify "$RESTORE_IMAGE" >/dev/null
CHECK="$name"
in_check() { docker exec -i "$CHECK" "$@"; }

# The image's first-boot server listens on the socket only, so a TCP answer means the real server is up.
for _ in $(seq 60); do
  in_check pg_isready -q -h 127.0.0.1 -U postgres && break
  sleep 1
done
in_check pg_isready -q -h 127.0.0.1 -U postgres || { echo "The throwaway Postgres did not start." >&2; exit 1; }

# Streamed in, not docker cp, so Windows paths never reach the docker CLI.
in_check sh -c "cat > /tmp/backup.dump" <"$FILE"
in_check createdb -h 127.0.0.1 -U postgres restore_check
# A dump of named schemas recreates them, and a new database already has an empty public schema.
if [ -n "${BACKUP_SCHEMAS:-}" ]; then
  for schema in ${BACKUP_SCHEMAS//,/ }; do
    in_check psql -h 127.0.0.1 -U postgres -d restore_check -X -q -c "drop schema if exists \"$schema\" cascade"
  done
fi
if ! in_check pg_restore -h 127.0.0.1 -U postgres --no-owner --no-acl --exit-on-error -d restore_check /tmp/backup.dump; then
  echo "VERIFY FAILED: the dump did not restore cleanly." >&2
  exit 1
fi

fail=0
src_tables="$(query "select count(*) from pg_tables where schemaname = 'public'")"
dst_tables="$(in_check psql -h 127.0.0.1 -U postgres -d restore_check -X -tAc "select count(*) from pg_tables where schemaname = 'public'" | tr -d '\r')"
if [ "$src_tables" = "$dst_tables" ]; then echo "ok   tables in public: $dst_tables"; else echo "FAIL tables in public: source $src_tables, restored $dst_tables"; fail=1; fi

# The dump is one snapshot between the "before" and "after" counts, so a busy table may land anywhere in that range.
for t in "${KEY_TABLES[@]}"; do
  b="$(awk -v t="$t" '$1 == t { print $2 }' <<<"$before")"
  a="$(awk -v t="$t" '$1 == t { print $2 }' <<<"$after")"
  r="$(in_check psql -h 127.0.0.1 -U postgres -d restore_check -X -tAc "select count(*) from public.\"$t\"" | tr -d '\r')" || r="missing"
  lo=$((b < a ? b : a)); hi=$((b > a ? b : a))
  if [[ "$r" =~ ^[0-9]+$ ]] && [ "$r" -ge "$lo" ] && [ "$r" -le "$hi" ]; then
    echo "ok   $t: $r rows"
  else
    echo "FAIL $t: restored $r, source $b before and $a after the dump"; fail=1
  fi
done

if [ "$fail" = 0 ]; then echo "VERIFIED: $FILE restores and matches the source."; else echo "VERIFY FAILED for $FILE" >&2; exit 1; fi
