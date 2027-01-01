FROM node:22-bookworm-slim AS build
WORKDIR /opt/parallax
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm test && npm prune --omit=dev --offline
FROM node:22-bookworm-slim
WORKDIR /opt/parallax
COPY --from=build /opt/parallax/node_modules node_modules
COPY --from=build /opt/parallax/dist dist
COPY --from=build /opt/parallax/public public
COPY data data
COPY ops/schema.sql ops/schema.sql
# The runtime invokes node directly. Leave the package manager in the build stage.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
ENV HOST=0.0.0.0
USER node
EXPOSE 3000
CMD ["node","dist/main.js"]
