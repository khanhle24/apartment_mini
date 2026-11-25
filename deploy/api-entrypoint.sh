#!/bin/sh
# Mỗi lần container API khởi động: áp các migration mới (an toàn khi chạy lại), sau đó mới chạy server.
# Migration lỗi thì dừng luôn, không mở server với DB sai cấu trúc.
set -e
/app/node_modules/.bin/prisma migrate deploy --schema /app/backend/prisma/schema.prisma
exec "$@"
