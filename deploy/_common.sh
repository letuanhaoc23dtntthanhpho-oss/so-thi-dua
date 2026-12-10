#!/usr/bin/env bash
# Biến và hàm dùng chung cho các script deploy (được `source`, không chạy trực tiếp).
SOTD_HOME="${SOTD_HOME:-/srv/sotd}"
SOTD_ENV="$SOTD_HOME/.env"
BACKUP_DIR="$SOTD_HOME/backups"
FILES_DIR="$SOTD_HOME/files"
# Thư mục chứa docker-compose.prod.yml: mặc định là bản đang chạy ($SOTD_HOME/app).
COMPOSE_DIR="${COMPOSE_DIR:-$SOTD_HOME/app}"

compose() {
  docker compose -p sotd --env-file "$SOTD_ENV" -f "$COMPOSE_DIR/docker-compose.prod.yml" "$@"
}

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
die() { printf 'LỖI: %s\n' "$*" >&2; exit 1; }
