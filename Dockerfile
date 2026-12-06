# Game server + built client in one image (docs/deploy.md, "Own server").
# Build with Node + pnpm (the workspace's own tools), run on Bun distroless: no shell,
# no package manager, no node_modules — just bun and one bundled file.

FROM node:22.20.0-bookworm-slim AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/client/package.json apps/client/
COPY apps/server/package.json apps/server/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY apps apps
COPY packages packages
# The page talks to the server it came from, whatever the domain.
RUN VITE_SERVER_URL=same-origin pnpm --filter @cg/client build \
 && pnpm --filter @cg/server build --standalone

FROM oven/bun:1.4.2-distroless
WORKDIR /app
COPY --from=build /repo/apps/server/dist/ ./
COPY --from=build /repo/apps/client/dist/ ./public/
ENV NODE_ENV=production PORT=2567 STATIC_DIR=/app/public
EXPOSE 2567
USER nonroot
ENTRYPOINT ["/usr/local/bin/bun", "index.js"]
