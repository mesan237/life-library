# One image for the web and worker processes (fly.toml, ticket 23).

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The build checks that the required variables exist (src/env.ts). These
# placeholders only satisfy that check: nothing connects to them, and the real
# values come from Fly secrets at run time.
RUN DATABASE_URL=postgres://build:build@localhost:5432/build \
    BETTER_AUTH_SECRET=build-placeholder-not-a-real-secret-0000000000 \
    BETTER_AUTH_URL=http://localhost:3000 \
    npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# Production dependencies only; tsx runs the worker, migrations and scripts.
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/build ./build
COPY drizzle ./drizzle
COPY src/lib ./src/lib
COPY src/worker ./src/worker
COPY scripts/create-invitations.ts ./scripts/create-invitations.ts
USER node
EXPOSE 3000
CMD ["node", "build"]
