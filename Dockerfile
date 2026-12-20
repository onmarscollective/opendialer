FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
# The server needs its runtime packages (pg); the lockfile keeps them identical to the build.
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.mjs ./server.mjs
COPY --from=build /app/file-storage.mjs ./file-storage.mjs
COPY --from=build /app/workflow-engine.mjs ./workflow-engine.mjs
COPY --from=build /app/workflow-nodes.mjs ./workflow-nodes.mjs
COPY --from=build /app/workflow-reports.mjs ./workflow-reports.mjs
COPY --from=build /app/workflow-drip.mjs ./workflow-drip.mjs
COPY --from=build /app/workflow-durable.mjs ./workflow-durable.mjs
COPY --from=build /app/apify-client.mjs ./apify-client.mjs
COPY --from=build /app/apify-job.mjs ./apify-job.mjs
COPY --from=build /app/workflow-sms.mjs ./workflow-sms.mjs
COPY --from=build /app/posthog-diagnostics.mjs ./posthog-diagnostics.mjs
EXPOSE 3000
CMD ["node", "server.mjs"]
