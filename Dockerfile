# Multi-stage image for Google Cloud Run.
FROM oven/bun:1.2.15 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run typecheck && bun run test && bun run build

FROM oven/bun:1.2.15 AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.js ./server.js
USER bun
ENV PORT=8080
EXPOSE 8080
CMD ["bun", "run", "start"]
