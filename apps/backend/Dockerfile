FROM node:20-bookworm-slim AS build
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm install --legacy-peer-deps
COPY nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build \
    && npm prune --omit=dev --legacy-peer-deps

FROM node:20-bookworm-slim AS runner
RUN apt-get update \
    && apt-get install -y --no-install-recommends poppler-utils ca-certificates openssh-client \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 1001 --home-dir /app --create-home --shell /usr/sbin/nologin provix
WORKDIR /app
ENV NODE_ENV=production
ENV PROVIX_ROOT=/app
COPY --from=build --chown=provix:provix /app/node_modules ./node_modules
COPY --from=build --chown=provix:provix /app/dist ./dist
COPY --from=build --chown=provix:provix /app/package.json ./
COPY --chown=provix:provix scripts/mkauth-import ./scripts/mkauth-import
# createProvider executa estes scripts via node (v001 e as versoes released).
# Copiar so lib/ quebra o cadastro: Cannot find module v001_schema_base.js.
COPY --chown=provix:provix scripts/migrations ./scripts/migrations
RUN mkdir -p /app/uploads /app/certs && chown -R provix:provix /app/uploads /app/certs
USER provix
EXPOSE 3001
CMD ["node", "dist/main.js"]
