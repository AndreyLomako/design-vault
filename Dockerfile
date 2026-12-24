# Stage 1: Build Studio UI
FROM node:24-slim AS studio-builder
WORKDIR /app/studio
COPY studio/package*.json ./
RUN npm install
COPY studio/ ./
RUN npm run build

# Stage 2: Build Backend Server
FROM node:24-slim AS server-builder
WORKDIR /app/server
COPY server/package*.json ./
RUN npm install
COPY server/ ./
RUN npm run build

# Stage 3: Production Runtime
FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY server/package*.json ./server/
RUN cd server && npm install --omit=dev

COPY --from=server-builder /app/server/dist ./server/dist
COPY --from=studio-builder /app/studio/dist ./studio/dist
COPY skill ./skill

RUN mkdir -p /app/data/vault

EXPOSE 4310
CMD ["node", "server/dist/index.js"]
