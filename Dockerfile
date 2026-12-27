# Multi-stage production build for Heimdal backend + SPA (ECS Fargate eu-north-1)
FROM node:22-bookworm-slim AS builder
WORKDIR /app

# Install full dependencies (needed for Vite 8 / Rolldown + esbuild).
# Remove stale lockfile on fallback to avoid npm/cli#4828 missing optional native bindings.
COPY package.json package-lock.json* bun.lock* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund || (rm -f package-lock.json && npm install --no-audit --no-fund); else npm install --no-audit --no-fund; fi

COPY . .

# Build frontend SPA and bundle Express + WebSocket server to ESM JS
ENV NODE_ENV=production
RUN npm run build && npm run build:server

# --- Runtime stage (minimal, non-root) ---
FROM node:22-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json* ./
RUN (if [ -f package-lock.json ]; then npm ci --omit=dev --no-audit --no-fund || (rm -f package-lock.json && npm install --omit=dev --no-audit --no-fund); else npm install --omit=dev --no-audit --no-fund; fi) \
  && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server
COPY --from=builder /app/public ./public

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist-server/server.mjs"]
