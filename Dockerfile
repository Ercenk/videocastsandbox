FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY public ./public
RUN npm run build:hosted

FROM node:24-bookworm-slim AS runtime-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=runtime-deps /app/node_modules ./node_modules
COPY --from=build /app/dist-hosted ./dist-hosted
COPY package.json ./
COPY src/protocol.ts ./src/protocol.ts
COPY server/hosted.ts server/input.ts server/play.ts server/scene.ts ./server/
USER node
EXPOSE 8080
CMD ["node", "server/hosted.ts"]
