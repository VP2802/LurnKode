FROM oven/bun:1.4.5-alpine
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --production --frozen-lockfile || (rm -f bun.lock && bun install --production)
COPY src ./src
USER bun
EXPOSE 4004
CMD ["bun", "src/server.ts"]
