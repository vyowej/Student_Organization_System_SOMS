# Multi-stage production Dockerfile for UNIDOS (WMSU SOMS)
# Compatible with Railway, Fly.io, Render, Google Cloud Run, and VPS Docker hosts.
FROM node:22-alpine AS builder
WORKDIR /app

COPY package*.json ./
COPY backend/package*.json ./backend/
COPY scripts/ensure-env.js ./scripts/ensure-env.js
RUN npm ci --ignore-scripts && npm --prefix backend ci

COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=5000

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/database ./database
COPY --from=builder /app/backend ./backend

EXPOSE 5000
CMD ["node", "backend/server.js"]
