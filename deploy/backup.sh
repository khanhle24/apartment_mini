#!/usr/bin/env bash
# Sao lưu DB + ảnh/video tải lên. Chạy hằng đêm bằng cron (xem docs/DEPLOY.md):
#   30 2 * * * /opt/chungcu/deploy/backup.sh >> /var/log/chungcu-backup.log 2>&1
# Kết quả: $BACKUP_DIR/db-<thời gian>.dump và uploads-<thời gian>.tar.gz; xóa bản cũ hơn BACKUP_KEEP_DAYS ngày;
# có BACKUP_REMOTE thì đẩy thêm ra ngoài VPS bằng rclone (nên dùng remote "crypt" để mã hóa).
set -euo pipefail
cd "$(dirname "$0")"

# Đọc một biến trong .env (không "source" cả tệp vì có giá trị chứa ký tự đặc biệt như < >)
env_get() { grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- || true; }

BACKUP_DIR="$(env_get BACKUP_DIR)"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/chungcu}"
KEEP_DAYS="$(env_get BACKUP_KEEP_DAYS)"
KEEP_DAYS="${KEEP_DAYS:-30}"
REMOTE="$(env_get BACKUP_REMOTE)"
STAMP="$(date +%Y%m%d-%H%M%S)"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
umask 077

echo "[$(date '+%F %T')] Bắt đầu sao lưu vào $BACKUP_DIR"

# 1. Database: định dạng custom của pg_dump (nén sẵn, khôi phục chọn lọc được)
db_file="$BACKUP_DIR/db-$STAMP.dump"
docker compose exec -T db pg_dump -U chungcu -d chungcu -Fc >"$db_file.partial"
mv "$db_file.partial" "$db_file"

# 2. Ảnh/video người dùng tải lên (volume "uploads", gắn ở /data/storage trong container api)
up_file="$BACKUP_DIR/uploads-$STAMP.tar.gz"
docker compose exec -T api tar -C /data -czf - storage >"$up_file.partial"
mv "$up_file.partial" "$up_file"

# Bản sao lưu rỗng là dấu hiệu lỗi: báo và dừng (cron sẽ ghi lại vào log)
if [ ! -s "$db_file" ]; then
  echo "LỖI: tệp sao lưu DB rỗng: $db_file" >&2
  exit 1
fi
echo "Đã tạo $(du -h "$db_file" | cut -f1) $db_file"
echo "Đã tạo $(du -h "$up_file" | cut -f1) $up_file"

# 3. Xóa bản cũ
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'uploads-*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete

# 4. Đẩy ra ngoài VPS (VPS hỏng vẫn còn dữ liệu)
if [ -n "$REMOTE" ]; then
  rclone copy "$BACKUP_DIR" "$REMOTE" --include "*-$STAMP.*"
  # Giữ cùng số ngày ở nơi lưu ngoài
  rclone delete "$REMOTE" --min-age "${KEEP_DAYS}d" || true
  echo "Đã đẩy lên $REMOTE"
fi

echo "[$(date '+%F %T')] Sao lưu xong"
