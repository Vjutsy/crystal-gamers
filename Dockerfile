# Game server + built client in one image (docs/deploy.md, "Own server").
# Nothing is compiled here: `make build` (on a dev machine, with pnpm) fills build/ and it is
# committed, so the server only copies files. The image is Bun distroless: no shell,
# no package manager, no node_modules — just bun and one bundled file.

FROM oven/bun:1.4.2-distroless
WORKDIR /app
COPY build/ ./
ENV NODE_ENV=production PORT=2567 STATIC_DIR=/app/public
EXPOSE 2567
USER nonroot
ENTRYPOINT ["/usr/local/bin/bun", "index.js"]
