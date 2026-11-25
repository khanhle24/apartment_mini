# Image API (Node 20 + Prisma). Build từ thư mục gốc dự án:
#   docker build -f deploy/api.Dockerfile -t chungcu-api .
# Khi chạy: tự áp migration rồi mới mở server (xem deploy/api-entrypoint.sh).

FROM node:20-bookworm-slim AS deps
WORKDIR /app
# Prisma cần OpenSSL để chọn đúng engine
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
# Chỉ cài gói chạy thật của backend (không cài frontend, không cài công cụ lint/test)
RUN npm ci --workspace backend --include-workspace-root=false --omit=dev --no-audit --no-fund
COPY backend/prisma backend/prisma
RUN ./node_modules/.bin/prisma generate --schema backend/prisma/schema.prisma

FROM node:20-bookworm-slim
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /data/storage && chown node:node /data/storage
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY backend/package.json backend/
COPY backend/prisma backend/prisma
COPY backend/src backend/src
COPY backend/scripts backend/scripts
COPY deploy/api-entrypoint.sh /usr/local/bin/api-entrypoint.sh
RUN chmod +x /usr/local/bin/api-entrypoint.sh
WORKDIR /app/backend
# Không chạy bằng root
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
ENTRYPOINT ["/usr/local/bin/api-entrypoint.sh"]
CMD ["node", "src/server.js"]
