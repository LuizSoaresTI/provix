FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm install --legacy-peer-deps
COPY . .
ARG NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=
ENV NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=$NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
ENV NEXT_PUBLIC_APP_VERSION=1.2.0
ENV NODE_ENV=production
RUN npm run build

FROM node:20-bookworm-slim AS runner
RUN useradd --system --uid 1001 --home-dir /app --create-home --shell /usr/sbin/nologin provix
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=provix:provix /app/package.json /app/package-lock.json ./
COPY --from=build --chown=provix:provix /app/node_modules ./node_modules
COPY --from=build --chown=provix:provix /app/.next ./.next
COPY --from=build --chown=provix:provix /app/public ./public
COPY --from=build --chown=provix:provix /app/next.config.js ./
USER provix
EXPOSE 3000
CMD ["npx", "next", "start", "-p", "3000"]
