# Debian slim, not Alpine: Temporal's worker ships a native (Rust) library built
# against glibc, and Alpine uses musl.
FROM node:22-bookworm-slim AS build
WORKDIR /app
# Copy manifests first so dependency layers are cached until they change.
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# Never run as root: limits the damage if the app is compromised.
USER node
EXPOSE 3000
# Same image for both roles; compose overrides this for the worker.
# "node" directly, not "npm start", so SIGTERM reaches the app.
CMD ["node", "dist/server.js"]
