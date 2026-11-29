# syntax=docker/dockerfile:1
# Two images from one file: `api` (Fastify + local PGlite, or Supabase via DATABASE_URL) and `web` (static
# build behind nginx, proxying /v1 to the API). `docker compose up` builds and wires both. No keys needed.
ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

# ---------- API ----------
FROM base AS api
COPY . .
RUN pnpm install --frozen-lockfile --filter @scout/api...
ENV NODE_ENV=production \
    PORT=8787 \
    HOST=0.0.0.0 \
    PGLITE_DIR=/data/pglite
RUN mkdir -p /data && chown -R node:node /data
VOLUME /data
USER node
WORKDIR /app/apps/api
EXPOSE 8787
CMD ["./node_modules/.bin/tsx", "src/server.ts"]

# ---------- Web (build) ----------
FROM base AS web-build
COPY . .
RUN pnpm install --frozen-lockfile --filter @scout/web... && pnpm --filter @scout/web build

# ---------- Web (serve) ----------
FROM nginx:1.27-alpine AS web
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
