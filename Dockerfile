FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY index.html home.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY server ./server
COPY games ./games
RUN npm run build:hosted
RUN node --input-type=module <<'NODE'
import { cpSync } from 'node:fs'
import { slugs } from './games/registry.ts'
cpSync('games/registry.ts', 'runtime-games/registry.ts')
for (const slug of slugs) {
  for (const file of ['server.ts', 'shared.ts']) {
    cpSync(`games/${slug}/${file}`, `runtime-games/${slug}/${file}`)
  }
}
NODE

FROM node:24-bookworm-slim AS runtime-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ARG VCS_REF
LABEL org.opencontainers.image.revision=$VCS_REF
LABEL org.opencontainers.image.source="https://github.com/Ercenk/videocastsandbox"
ENV NODE_ENV=production
COPY --from=runtime-deps /app/node_modules ./node_modules
COPY --from=build /app/dist-hosted ./dist-hosted
COPY package.json ./
COPY src/protocol.ts ./src/protocol.ts
COPY src/seasonal.ts ./src/seasonal.ts
COPY src/seasonal-records.ts ./src/seasonal-records.ts
COPY --from=build /app/runtime-games ./games
COPY --from=build /app/server ./server
USER node
EXPOSE 8080
CMD ["node", "server/hosted.ts"]
