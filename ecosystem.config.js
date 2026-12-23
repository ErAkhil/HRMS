/**
 * PM2 process config — use for VPS / bare-metal deployments.
 *
 * Start:   pm2 start ecosystem.config.js --env production
 * Reload:  pm2 reload ecosystem.config.js --env production
 * Save:    pm2 save  (persist across reboots via `pm2 startup`)
 * Logs:    pm2 logs  /  pm2 monit  (files in logs/ at the project root)
 *
 * DOMAIN (e.g. hr.example.com) must be set when PM2 reads this file: scripts/deploy.sh takes it from
 * the root .env. It sets the public addresses below, which win over the localhost ones in the .env files.
 * Without it they come from backend/.env and frontend/.env as before.
 */

const path = require("path");

const logs = (file) => path.join(__dirname, "logs", file);
const PUBLIC_URL = process.env.DOMAIN ? `https://${process.env.DOMAIN}` : undefined;
// The API reads CORS_ORIGIN while loading, before backend/.env, so it has to come from here.
const apiUrls = PUBLIC_URL ? { CORS_ORIGIN: PUBLIC_URL, APP_URL: PUBLIC_URL } : {};
const webUrls = PUBLIC_URL
  ? { AUTH_URL: PUBLIC_URL, NEXTAUTH_URL: PUBLIC_URL, NEXT_PUBLIC_APP_URL: PUBLIC_URL }
  : {};

module.exports = {
  apps: [
    /* ─── NestJS API ───────────────────────────────────────────── */
    {
      name: "unikove-api",
      cwd: path.join(__dirname, "backend"),
      script: "dist/src/main.js",

      // More than one needs REDIS_URL in backend/.env: without it, chat, calls and limits stay in each process.
      instances: Number(process.env.API_INSTANCES || 1),
      exec_mode: "cluster",

      // Restart if RSS exceeds 512 MB
      max_memory_restart: "512M",

      // Graceful shutdown: wait up to 10 s for in-flight requests
      kill_timeout: 10000,
      listen_timeout: 8000,

      // Logging
      out_file: logs("api-out.log"),
      error_file: logs("api-err.log"),
      merge_logs: true,
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",

      env_production: {
        NODE_ENV: "production",
        PORT: 3001,
        TRUST_PROXY: 1,
        RUN_JOBS: "false",
        ...apiUrls,
      },
    },

    /* ─── Scheduled jobs: the API code, but nginx sends it no visitors ─ */
    {
      name: "unikove-worker",
      cwd: path.join(__dirname, "backend"),
      script: "dist/src/main.js",
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "512M",
      kill_timeout: 10000,

      out_file: logs("worker-out.log"),
      error_file: logs("worker-err.log"),
      merge_logs: true,
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",

      env_production: {
        NODE_ENV: "production",
        PORT: 3003,
        RUN_JOBS: "true",
        ...apiUrls,
      },
    },

    /* ─── Next.js Web ───────────────────────────────────────────── */
    {
      name: "unikove-web",
      cwd: path.join(__dirname, "frontend"),
      script: "node_modules/next/dist/bin/next",
      args: "start --port 3000",

      // Cluster mode: one worker per CPU core (Next.js is stateless)
      instances: "max",
      exec_mode: "cluster",

      max_memory_restart: "1G",
      kill_timeout: 10000,
      listen_timeout: 12000,

      out_file: logs("web-out.log"),
      error_file: logs("web-err.log"),
      merge_logs: true,
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",

      env_production: {
        NODE_ENV: "production",
        PORT: 3000,
        ...webUrls,
      },
    },
  ],
};
