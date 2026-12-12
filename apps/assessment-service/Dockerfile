# Multi-stage Dockerfile for M3 Assessment Microservice
FROM oven/bun:1.3.14-alpine AS base
WORKDIR /app

# Install dependencies
FROM base AS dependencies
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile || bun install

# Development image
FROM base AS development
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
EXPOSE 4003
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=5 \
  CMD bun -e 'fetch("http://127.0.0.1:4003/health/live").then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))'
CMD ["bun", "run", "src/index.ts"]

# Production image
FROM base AS runner
ENV NODE_ENV=production
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
EXPOSE 4003
USER bun
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=5 \
  CMD bun -e 'fetch("http://127.0.0.1:4003/health/live").then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))'
CMD ["bun", "run", "src/index.ts"]
