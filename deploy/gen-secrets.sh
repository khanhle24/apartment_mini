#!/usr/bin/env bash
# Sinh khóa bí mật cho deploy/.env (chạy một lần khi cài). Không cần cài Node trên VPS: chạy trong image API.
#   cd deploy && ./gen-secrets.sh
set -euo pipefail
cd "$(dirname "$0")"
docker build -q -f api.Dockerfile -t chungcu-api .. >/dev/null
docker run --rm --entrypoint node chungcu-api scripts/gen-secrets.js
