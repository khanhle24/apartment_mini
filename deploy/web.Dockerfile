# Image web: build giao diện React rồi phục vụ bằng Caddy (tự cấp HTTPS, chuyển /api và /socket.io sang API).
#   docker build -f deploy/web.Dockerfile -t chungcu-web .

FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace frontend --include-workspace-root=false --no-audit --no-fund
COPY frontend frontend
RUN npm run build -w frontend

FROM caddy:2.8-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/frontend/dist /srv
