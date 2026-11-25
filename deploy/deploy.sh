#!/usr/bin/env bash
# Cập nhật hệ thống lên phiên bản mới nhất của nhánh main:
#   sao lưu → lấy code mới → build → khởi động lại (API tự áp migration) → kiểm tra sức khỏe.
#   cd /opt/chungcu/deploy && ./deploy.sh
# Nên chạy vào giờ ít người dùng (vd sau 22:00, tránh giờ chốt xe 21:30 và hạn thanh toán).
set -euo pipefail
cd "$(dirname "$0")"

env_get() { grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- || true; }
DOMAIN="$(env_get DOMAIN)"
[ -n "$DOMAIN" ] || {
  echo "Thiếu DOMAIN trong deploy/.env" >&2
  exit 1
}

previous="$(git -C .. rev-parse --short HEAD)"
echo "Phiên bản hiện tại: $previous"

# 1. Sao lưu trước khi đổi bất cứ thứ gì (lần cài đầu chưa có container thì bỏ qua)
if docker compose ps --status running --services 2>/dev/null | grep -qx db; then
  ./backup.sh
else
  echo "Chưa có DB đang chạy: bỏ qua sao lưu (lần cài đầu)"
fi

# 2. Lấy code mới (chỉ tiến lên, không ghi đè thay đổi tay trên VPS)
git -C .. pull --ff-only
current="$(git -C .. rev-parse --short HEAD)"
echo "Phiên bản mới: $current"

# 3. Build và khởi động lại
docker compose build --pull
docker compose up -d --remove-orphans

# 4. Chờ API khỏe (migration chạy lúc khởi động)
curl_opts=(-fsS --max-time 5)
[ "$DOMAIN" = "localhost" ] && curl_opts+=(-k)
for i in $(seq 1 30); do
  if curl "${curl_opts[@]}" "https://$DOMAIN/api/health" >/dev/null 2>&1; then
    echo "API đã chạy: https://$DOMAIN"
    docker image prune -f >/dev/null
    exit 0
  fi
  sleep 4
done

cat >&2 <<EOF
API không lên sau 2 phút. Xem log: docker compose logs --tail=100 api
Quay lại phiên bản cũ:
  git -C .. checkout $previous && docker compose up -d --build
Nếu migration đã chạy dở, khôi phục DB từ bản sao lưu vừa tạo (./restore.sh, docs/DEPLOY.md).
EOF
exit 1
