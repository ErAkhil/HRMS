FROM node:22-alpine AS builder
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npx prisma generate && npm run build

# One-off schema step (docker compose --profile tools run --rm migrate). Keeps the dev packages,
# because the Prisma CLI is one, plus prisma/schema.prisma and prisma.config.ts.
# Never runs on its own: the API image below has no Prisma CLI.
FROM builder AS migrate
CMD ["npx", "prisma", "db", "push"]

FROM builder AS prod-deps
RUN npm prune --omit=dev --ignore-scripts

# Last stage, so a build without a target gives the API image.
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nestjs
# The generated Prisma client lives in node_modules, so it comes along with them.
COPY --from=prod-deps /app/package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
# The logger writes to ./logs.
RUN mkdir logs && chown nestjs:nodejs logs
USER nestjs
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/api/v1/health || exit 1
CMD ["node", "dist/src/main.js"]
