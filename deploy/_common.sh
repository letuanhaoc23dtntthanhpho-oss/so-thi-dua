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

# Khóa chung để deploy / sao lưu / khôi phục không chạy chồng nhau.
# Script con (vd backup.sh gọi từ remote-deploy.sh) kế thừa khóa qua SOTD_LOCKED.
take_lock() {
  [ "${SOTD_LOCKED:-}" = 1 ] && return 0
  exec 9> "$SOTD_HOME/.ops.lock"
  flock -w 900 9 || die "Đang có deploy/sao lưu/khôi phục khác chạy quá 15 phút — thử lại sau."
  export SOTD_LOCKED=1
}
