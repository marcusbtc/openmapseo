FROM node:22.24-bookworm-slim AS build
WORKDIR /src
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
COPY scripts ./scripts
RUN npm ci
COPY . .
ARG DATABASE_URL=file:./dados/app.db
ENV DATABASE_URL=$DATABASE_URL
RUN node scripts/db.mjs --generate && npx next build

FROM node:22.24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /srv
ENV NODE_ENV=production
COPY --from=build --chmod=755 /src /srv
RUN mkdir -p /srv/.next/cache && chmod -R a+rwX /srv/.next
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["sh", "/srv/docker/entrypoint.sh"]
CMD ["sh", "-c", "if [ -r /segredos/env ]; then . /segredos/env; fi && mkdir -p /srv/dados && if [ -z \"$DATABASE_URL\" ]; then export DATABASE_URL=file:/srv/dados/app.db; fi && node scripts/db.mjs --no-generate --check-build && exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p \"${PORT:-3000}\""]
