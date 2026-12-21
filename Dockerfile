# syntax=docker/dockerfile:1

# ==============================================================================
# Stage 1: Build frontend SPA (Vite) + install dependencies
# ==============================================================================
FROM node:20-alpine AS builder

WORKDIR /app

# Native build deps for optional binary modules (e.g., better-sqlite3)
RUN apk add --no-cache python3 make g++

COPY package.json ./
RUN npm install --legacy-peer-deps

COPY . .
RUN npm run build

# ==============================================================================
# Stage 2: Production runtime (non-root user, unified HTTP + WebSocket server)
# ==============================================================================
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Copy runtime dependencies and compiled assets
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/server ./server
COPY --from=builder --chown=node:node /app/server.ts ./server.ts
COPY --from=builder --chown=node:node /app/src/db ./src/db
COPY --from=builder --chown=node:node /app/src/lib/firebase-admin.ts ./src/lib/firebase-admin.ts
COPY --from=builder --chown=node:node /app/offline ./offline
COPY --from=builder --chown=node:node /app/firebase-applet-config.json ./firebase-applet-config.json
COPY --from=builder --chown=node:node /app/metadata.json ./metadata.json
COPY --from=builder --chown=node:node /app/tsconfig.json ./tsconfig.json
COPY --from=builder --chown=node:node /app/package.json ./package.json

RUN chown node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "const http=require('http');http.get('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1));"

CMD ["npm", "run", "start"]
