#!/usr/bin/env bash
# Khôi phục bản sao lưu DB vào MỘT DATABASE MỚI (không bao giờ ghi đè DB đang chạy).
#
#   ./restore.sh verify <tệp .dump>   Thử khôi phục vào DB tạm, đếm số dòng các bảng chính rồi xóa DB tạm.
#                                     Nên chạy mỗi tháng để chắc chắn bản sao lưu dùng được.
#   ./restore.sh <tệp .dump>          Khôi phục vào DB mới "chungcu_restore_<thời gian>" và in hướng dẫn chuyển sang.
#
# Ảnh/video: giải nén uploads-*.tar.gz bằng tay (xem docs/DEPLOY.md, mục Khôi phục).
set -euo pipefail
cd "$(dirname "$0")"

usage() {
  echo "Cách dùng: $0 [verify] <tệp db-*.dump>" >&2
  exit 1
}

mode="restore"
if [ "${1:-}" = "verify" ]; then
  mode="verify"
  shift
fi
dump="${1:-}"
[ -n "$dump" ] && [ -f "$dump" ] || usage

target="chungcu_restore_$(date +%Y%m%d_%H%M%S)"
psql() { docker compose exec -T db psql -U chungcu -v ON_ERROR_STOP=1 "$@"; }

echo "Tạo database $target"
psql -d chungcu -c "CREATE DATABASE \"$target\""

echo "Khôi phục $dump vào $target"
docker compose exec -T db pg_restore -U chungcu -d "$target" --no-owner --exit-on-error <"$dump"

echo "Số dòng một số bảng chính:"
psql -d "$target" -c 'SELECT
  (SELECT count(*) FROM "User") AS users,
  (SELECT count(*) FROM "Room") AS rooms,
  (SELECT count(*) FROM "Contract") AS contracts,
  (SELECT count(*) FROM "Invoice") AS invoices,
  (SELECT count(*) FROM "Payment") AS payments,
  (SELECT max("createdAt") FROM "AuditLog") AS last_audit'

if [ "$mode" = "verify" ]; then
  psql -d chungcu -c "DROP DATABASE \"$target\""
  echo "Bản sao lưu khôi phục được. Đã xóa DB tạm $target."
  exit 0
fi

cat <<EOF

Đã khôi phục vào database "$target". DB đang chạy (chungcu) KHÔNG bị đụng tới.
Muốn chuyển hẳn sang bản khôi phục:
  1. docker compose stop api
  2. docker compose exec db psql -U chungcu -d postgres -c 'ALTER DATABASE chungcu RENAME TO chungcu_old_$(date +%Y%m%d)'
  3. docker compose exec db psql -U chungcu -d postgres -c 'ALTER DATABASE "$target" RENAME TO chungcu'
  4. docker compose start api
Giữ chungcu_old_* vài ngày rồi mới xóa.
EOF
