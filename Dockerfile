FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/package*.json ./
RUN (if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi) && npm install -g tsx
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/shared ./shared
COPY --from=builder /app/server.ts ./server.ts
RUN mkdir -p /app/data && chown -R node:node /app
USER node
ENV PORT=3012
EXPOSE 3012
CMD ["tsx", "server.ts"]
