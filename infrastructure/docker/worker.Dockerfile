# Multi-stage production Dockerfile for @hms/worker
FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
COPY worker/package.json ./worker/
COPY frontend/package.json ./frontend/

RUN npm ci --workspace=@hms/shared --workspace=@hms/worker --include-workspace-root=false

COPY tsconfig.base.json ./
COPY shared ./shared
COPY worker ./worker

RUN npm run build --workspace=@hms/shared && npm run build --workspace=@hms/worker

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/shared/package.json ./shared/package.json
COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/worker/package.json ./worker/package.json
COPY --from=builder /app/worker/dist ./worker/dist

RUN addgroup -S hms && adduser -S hms -G hms
USER hms

WORKDIR /app/worker
CMD ["node", "dist/src/index.js"]
