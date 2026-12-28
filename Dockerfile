FROM prom/prometheus:v3.5.0 AS metrics
FROM node:22-alpine AS base
WORKDIR /app
COPY package*.json ./
FROM base AS build
RUN npm ci --no-audit --no-fund
COPY tsconfig.json vite.config.js index.html ./
COPY public ./public
COPY src ./src
RUN npm run build

FROM base AS app
ENV NODE_ENV=production HOST=0.0.0.0
RUN npm ci --omit=dev --no-audit --no-fund
COPY --from=build /app/dist ./dist
COPY server ./server
RUN mkdir -m 700 /app/keys && chown node:node /app/keys
ENV SOURCE_STORAGE_DIR=/app/keys
USER node
EXPOSE 3000
CMD ["node","server/index.js"]

# Single-container deployments run Prometheus on loopback only.
FROM app AS standalone
COPY --from=metrics /bin/prometheus /usr/local/bin/prometheus
