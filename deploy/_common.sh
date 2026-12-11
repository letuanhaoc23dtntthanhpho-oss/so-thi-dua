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

# --- Mật khẩu seed (SEED_*_PASSWORD): chỉ tồn tại trong .env lúc seed, xong là xóa giá trị (giữ khóa). ---
env_get() { # env_get <KEY> -> in giá trị (bỏ nháy đơn/kép bao ngoài)
  local v
  v="$(grep -E "^$1=" "$SOTD_ENV" 2> /dev/null | tail -n 1 | cut -d= -f2- | tr -d '\r' || true)"
  v="${v#\'}"; v="${v%\'}"; v="${v#\"}"; v="${v%\"}"
  printf '%s' "$v"
}
env_set() { # env_set <KEY> <giá trị> — ghi lại .env tại chỗ (giữ nguyên chủ sở hữu và chmod 600)
  local tmp
  tmp="$(mktemp)"
  { grep -v -E "^$1=" "$SOTD_ENV" || true; printf "%s='%s'\n" "$1" "$2"; } > "$tmp"
  cat "$tmp" > "$SOTD_ENV"
  rm -f "$tmp"
}
# Nếu KEY đang rỗng thì hỏi (nhập ẩn, >= 8 ký tự, không dùng ' " # \) rồi ghi vào .env cho lần seed này.
ensure_seed_secret() { # ensure_seed_secret <KEY> <câu hỏi>
  [ -n "$(env_get "$1")" ] && return 0
  local a b
  while true; do
    read -r -s -p "$2 (>= 8 ký tự): " a; echo
    read -r -s -p "Nhập lại: " b; echo
    [ "$a" = "$b" ] || { echo "Không khớp, nhập lại."; continue; }
    [ "${#a}" -ge 8 ] || { echo "Quá ngắn."; continue; }
    case "$a" in *"'"*|*'#'*|*'"'*|*'\'*) echo "Không dùng các ký tự ' \" # \\ trong mật khẩu."; continue;; esac
    env_set "$1" "$a"; return 0
  done
}
# Xóa giá trị mật khẩu seed khỏi .env (giữ khóa, giữ chmod 600) — gọi sau khi seed thành công.
blank_seed_secrets() {
  local tmp
  tmp="$(mktemp)"
  sed -E 's/^(SEED_(ADMIN|PRINCIPAL|DEMO)_PASSWORD)=.*/\1=/' "$SOTD_ENV" > "$tmp"
  cat "$tmp" > "$SOTD_ENV"
  rm -f "$tmp"
  chmod 600 "$SOTD_ENV"
  log "Đã xóa SEED_ADMIN/PRINCIPAL/DEMO_PASSWORD khỏi $SOTD_ENV (giữ khóa, giá trị rỗng)."
}

# Compose đổi cấu hình mạng (vd. MTU) "tại chỗ" làm hỏng DNS nội bộ của Docker: container không tra được
# tên `db` (đã tái hiện 2026-12-11). Nên khi cấu hình mạng muốn khác mạng đang có: down (giữ volume) trước.
net_sync() {
  local want have
  want="$(compose config 2>/dev/null \
    | sed -n 's/.*com\.docker\.network\.driver\.mtu: *"\{0,1\}\([0-9][0-9]*\)"\{0,1\}.*/\1/p' | head -n 1)"
  have="$(docker network inspect sotd_default \
    -f '{{index .Options "com.docker.network.driver.mtu"}}' 2>/dev/null)" || return 0
  [ "$have" = '<no value>' ] && have=''
  [ "$want" = "$have" ] && return 0
  log "Cấu hình mạng Docker đổi (MTU ${have:-mặc định} → ${want:-mặc định}): dừng container để tạo lại mạng."
  compose down
}
