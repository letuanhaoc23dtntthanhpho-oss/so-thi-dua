#!/usr/bin/env bash
# Chạy TRÊN VPS bởi deploy.ps1:  remote-deploy.sh <release.tar.gz>
# Giải nén -> sao lưu -> build -> migrate -> khởi động -> kiểm tra health; lỗi thì quay về image cũ.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

TARBALL="${1:-}"
[ -n "$TARBALL" ] && [ -f "$TARBALL" ] || die "Cách dùng: remote-deploy.sh <release.tar.gz>"
[ -f "$SOTD_ENV" ] || die "Chưa có $SOTD_ENV — chạy: bash $SOTD_HOME/incoming/deploy/setup-env.sh rồi deploy lại."

TS="$(date +%Y%m%d-%H%M%S)"
REL="$SOTD_HOME/releases/$TS"
mkdir -p "$REL" "$FILES_DIR" "$BACKUP_DIR" "$SOTD_HOME/caddy/data" "$SOTD_HOME/caddy/config"
tar -xzf "$TARBALL" -C "$REL"
log "Đã giải nén vào releases/$TS"

PREV_COMPOSE_DIR="$COMPOSE_DIR"
# 1. Sao lưu bản đang chạy (bỏ qua ở lần cài đầu khi chưa có container db)
if [ -f "$PREV_COMPOSE_DIR/docker-compose.prod.yml" ] && compose ps --status running --services 2>/dev/null | grep -qx db; then
  "$REL/deploy/backup.sh"
else
  log "Chưa có DB đang chạy — bỏ qua sao lưu (lần cài đầu)."
fi

# 2. Gắn tag image cũ để rollback
HAD_PREV=0
for img in sotd-api sotd-web; do
  if docker image inspect "$img:latest" > /dev/null 2>&1; then
    docker tag "$img:latest" "$img:prev"
    HAD_PREV=1
  fi
done

rollback() {
  log "THẤT BẠI — quay về image cũ."
  if [ "$HAD_PREV" = 1 ]; then
    for img in sotd-api sotd-web; do docker tag "$img:prev" "$img:latest" 2>/dev/null || true; done
    COMPOSE_DIR="$PREV_COMPOSE_DIR"
    compose up -d --no-build || true
  fi
  cat >&2 <<MSG
Nếu migration đã chạy và dữ liệu có vấn đề, khôi phục DB bằng:
  $SOTD_HOME/app/deploy/restore.sh $BACKUP_DIR/<sotd-db-...dump mới nhất>
Xem log:  docker compose -p sotd logs --tail 100 api
MSG
  exit 1
}

# 3. Build, migrate, khởi động (dùng compose của bản mới)
COMPOSE_DIR="$REL"
log "Build image (vài phút)"
compose build || rollback
log "Chạy migration"
compose run --rm api pnpm -s db:deploy || rollback
log "Khởi động"
compose up -d --remove-orphans || rollback

# 4. Chờ health tối đa 90 giây
OK=0
for _ in $(seq 1 45); do
  if compose exec -T api curl -fsS http://127.0.0.1:3000/api/v1/health > /dev/null 2>&1; then OK=1; break; fi
  sleep 2
done
[ "$OK" = 1 ] || rollback
log "API khỏe."

# 5. Chuyển liên kết app -> bản mới, dọn dẹp, giữ 5 release
ln -sfn "$REL" "$SOTD_HOME/app"
# shellcheck disable=SC2012
ls -1dt "$SOTD_HOME"/releases/*/ 2>/dev/null | tail -n +6 | xargs -r rm -rf --
rm -f "$TARBALL"
docker image prune -f > /dev/null
log "Hoàn tất triển khai $TS"
