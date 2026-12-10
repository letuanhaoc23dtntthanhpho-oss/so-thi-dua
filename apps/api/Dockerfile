# syntax=docker/dockerfile:1
# Build context = thư mục gốc repo:  docker build -f apps/api/Dockerfile .
FROM node:24-bookworm-slim AS build
ENV CI=true
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && npm install -g pnpm@10.28.0
WORKDIR /app

# Lớp cài phụ thuộc (cache được khi lockfile không đổi). Prisma cần schema cho postinstall.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/prisma.config.ts apps/api/
COPY apps/api/prisma apps/api/prisma
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY e2e/package.json e2e/
RUN pnpm install --frozen-lockfile --filter "@sotd/api..."

COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @sotd/api exec prisma generate \
    && pnpm --filter @sotd/api build

# ---------------------------------------------------------------------------
# Runtime: giữ node_modules đầy đủ (gồm prisma CLI + tsx) để chạy được
# `prisma migrate deploy` và các CLI (db:seed, db:seed-demo, push:keys, jobs:retention).
FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && npm install -g pnpm@10.28.0
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json /app/pnpm-workspace.yaml /app/pnpm-lock.yaml /app/tsconfig.base.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/packages/shared ./packages/shared
COPY --from=build --chown=node:node /app/apps/api ./apps/api
RUN mkdir -p /data/files && chown node:node /data/files
USER node
WORKDIR /app/apps/api
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/v1/health || exit 1
CMD ["node", "dist/server.js"]
