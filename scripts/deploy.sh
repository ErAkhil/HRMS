#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# deploy.sh — zero-downtime deploy for PM2-based VPS deployment
#
# Usage:
#   ./scripts/deploy.sh          # deploy both services
#   ./scripts/deploy.sh api      # rebuild + reload NestJS only
#   ./scripts/deploy.sh web      # rebuild + reload Next.js only
#   ./scripts/deploy.sh schema   # apply prisma/schema.prisma to the database (prisma db push)
#
# DOMAIN (the public host name, e.g. hr.example.com) comes from the shell or from .env in the
# project root. The browser code, CORS and sign-in addresses are built from it.
# The schema is never pushed on its own: run "schema" before "api" when an update changes it.
#
# Prerequisites on the server:
#   node 22+, npm, pm2 (npm i -g pm2), nginx
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

TARGET="${1:-all}"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOG_DIR="$REPO_ROOT/logs"

echo "▶  Unikove deploy — target: $TARGET"
echo "   Root: $REPO_ROOT"

mkdir -p "$LOG_DIR"
cd "$REPO_ROOT"

if [ -z "${DOMAIN:-}" ] && [ -f "$REPO_ROOT/.env" ]; then
  DOMAIN="$(sed -n 's/^DOMAIN=//p' "$REPO_ROOT/.env" | tail -n 1 | tr -d "\"'\r")"
fi
if [ -z "${DOMAIN:-}" ]; then
  echo "DOMAIN is not set. Put DOMAIN=hr.example.com in $REPO_ROOT/.env or export it."
  exit 1
fi
export DOMAIN
echo "   Public site: https://$DOMAIN"

# ─── 1. Pull latest code ─────────────────────────────────────────────────────
echo "▶  Pulling latest code..."
git pull --ff-only

# ─── 2. API (NestJS) ─────────────────────────────────────────────────────────
deploy_api() {
  echo "▶  Building NestJS API..."
  cd "$REPO_ROOT/backend"
  npm ci
  npm run prisma:generate
  npm run build
  cd "$REPO_ROOT"

  # --update-env so a changed DOMAIN reaches running processes.
  echo "▶  Reloading unikove-api and unikove-worker via PM2..."
  pm2 startOrReload ecosystem.config.js --only "unikove-api,unikove-worker" --env production --update-env
  pm2 save
}

# ─── 3. Web (Next.js) ────────────────────────────────────────────────────────
deploy_web() {
  echo "▶  Building Next.js..."
  cd "$REPO_ROOT/frontend"
  npm ci
  # Built into the browser code; wins over the localhost value in frontend/.env.
  NEXT_PUBLIC_WS_URL="https://$DOMAIN" npm run build

  # startOrReload, not reload: reload fails when the app was never started (first deploy).
  echo "▶  Reloading unikove-web via PM2..."
  cd "$REPO_ROOT"
  pm2 startOrReload ecosystem.config.js --only unikove-web --env production --update-env
  pm2 save
}

# ─── 4. Database schema: only when asked ─────────────────────────────────────
# Without --accept-data-loss, so it stops instead of dropping a column or table.
push_schema() {
  echo "▶  Applying the database schema (prisma db push)..."
  cd "$REPO_ROOT/backend"
  npm ci
  npx prisma db push
  cd "$REPO_ROOT"
}

# ─── Dispatch ────────────────────────────────────────────────────────────────
case "$TARGET" in
  api)    deploy_api  ;;
  web)    deploy_web  ;;
  schema) push_schema ;;
  all)
    deploy_api
    deploy_web
    ;;
  *)
    echo "Unknown target: $TARGET (use api | web | schema | all)"
    exit 1
    ;;
esac

echo "✓  Deploy complete. PM2 status:"
pm2 list
