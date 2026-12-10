# syntax=docker/dockerfile:1
# Build context = thư mục gốc repo:  docker build -f docker/web/Dockerfile .
FROM node:24-bookworm-slim AS build
ENV CI=true
RUN npm install -g pnpm@10.28.0
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY e2e/package.json e2e/
RUN pnpm install --frozen-lockfile --filter "@sotd/web..."
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @sotd/web build

FROM caddy:2
COPY --from=build /app/apps/web/dist /srv/web
COPY docker/web/Caddyfile /etc/caddy/Caddyfile
