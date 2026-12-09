# syntax=docker/dockerfile:1
#
# Frente Orbital — imagen para un servidor propio (la VM de Oracle Cloud).
#
# Arranca lo mismo que jugar.command: el servidor del juego en modo "dev"
# (sin la API cerrada de OpenFront: sin cuentas, tienda ni Turnstile) y el
# proxy de scripts/frente/proxy.mjs en el puerto 8080, que reparte /wN entre
# los workers. Caddy (compose.yaml) va delante con HTTPS.
#
# Se construye desde la raíz del repositorio:
#   docker build -f deploy/oracle/Dockerfile .
#
# (El Dockerfile de la raíz es el de producción de OpenFront, con nginx y su
# API; lo leen varios tests, por eso sigue ahí.)

FROM node:24-slim AS base
WORKDIR /app
RUN npm install --global --ignore-scripts npm@12.1.0

# Dependencias completas y compilación del cliente (static/).
FROM base AS build
ENV HUSKY=0
COPY package*.json .npmrc ./
COPY packages/engine/package.json ./packages/engine/
COPY packages/engine-api/package.json ./packages/engine-api/
COPY packages/engine-lib/package.json ./packages/engine-lib/
COPY packages/shared/package.json ./packages/shared/
COPY packages/zbin/package.json ./packages/zbin/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --ignore-scripts
COPY . .
ARG GIT_COMMIT=unknown
ENV GIT_COMMIT="$GIT_COMMIT"
RUN npm run build-prod

# Solo las dependencias de producción (tsx incluido: el servidor es TypeScript).
FROM base AS prod-deps
ENV HUSKY=0
COPY package*.json .npmrc ./
COPY packages/engine/package.json ./packages/engine/
COPY packages/engine-api/package.json ./packages/engine-api/
COPY packages/engine-lib/package.json ./packages/engine-lib/
COPY packages/shared/package.json ./packages/shared/
COPY packages/zbin/package.json ./packages/zbin/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --ignore-scripts

FROM base
COPY --from=prod-deps /app/node_modules ./node_modules
COPY package*.json tsconfig.json tsconfig.base.json client-api.json ./
COPY --from=build /app/static ./static
COPY resources ./resources
# Los mapas van dentro de static/; el servidor no lee resources/maps.
RUN rm -rf ./resources/maps
COPY src ./src
# node_modules/@openfront/* son enlaces a packages/: sin esta copia quedan
# colgando y el servidor no arranca.
COPY packages ./packages
COPY scripts/frente/proxy.mjs ./scripts/frente/proxy.mjs
COPY --chmod=755 deploy/oracle/entrypoint.sh /usr/local/bin/frente-entrypoint

ARG GIT_COMMIT=unknown
ENV GIT_COMMIT="$GIT_COMMIT" \
    GAME_ENV=dev \
    DOMAIN=localhost \
    TURNSTILE_SITE_KEY=1x00000000000000000000AA \
    NUM_WORKERS=2 \
    FRENTE_PORT=8080
RUN echo "$GIT_COMMIT" > static/commit.txt && chown -R node:node /app

USER node
EXPOSE 8080
ENTRYPOINT ["frente-entrypoint"]
