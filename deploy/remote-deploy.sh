#!/usr/bin/env bash
# Chạy TRÊN VPS (qua remote-run.sh, do deploy.ps1 gọi):  remote-deploy.sh <release.tar.gz>
# Giải nén -> sao lưu -> build -> migrate -> khởi động -> kiểm tra health; lỗi thì quay về image cũ
# (và khôi phục DB từ bản -pre nếu migration đã chạy).
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

TARBALL="${1:-}"
[ -n "$TARBALL" ] && [ -f "$TARBALL" ] || die "Cách dùng: remote-deploy.sh <release.tar.gz>"
[ -f "$SOTD_ENV" ] || die "Chưa có $SOTD_ENV — chạy: bash $SOTD_HOME/incoming/deploy/setup-env.sh rồi deploy lại."
take_lock

TS="$(date +%Y%m%d-%H%M%S)"
REL="$SOTD_HOME/releases/$TS"
mkdir -p "$REL" "$FILES_DIR" "$BACKUP_DIR" "$SOTD_HOME/caddy/data" "$SOTD_HOME/caddy/config"
tar -xzf "$TARBALL" -C "$REL"
log "Đã giải nén vào releases/$TS"

PREV_COMPOSE_DIR="$COMPOSE_DIR"
PRE_DUMP=""        # bản -pre do lần chạy này tạo (rỗng = lần cài đầu, không có gì để khôi phục)
MIG_BEFORE=""      # số migration đã áp trước khi chạy db:deploy
MIG_STARTED=0      # =1 khi đã bắt đầu bước migration
# 1. Sao lưu bản đang chạy. Lần cài đầu = chưa có volume dữ liệu DB; các lần sau bắt buộc sao lưu được.
if ! docker volume inspect sotd_pgdata > /dev/null 2>&1; then
  log "Chưa có dữ liệu DB — bỏ qua sao lưu (lần cài đầu)."
else
  [ -f "$PREV_COMPOSE_DIR/docker-compose.prod.yml" ] \
    || die "Có dữ liệu DB nhưng thiếu $PREV_COMPOSE_DIR/docker-compose.prod.yml — dừng, chưa thay đổi gì."
  if ! compose ps --status running --services | grep -qx db; then
    log "DB đang tắt — bật lại để sao lưu"
    compose up -d --wait db || die "Không bật được DB để sao lưu — dừng, chưa thay đổi gì."
  fi
  # Bản -pre mới nhất theo tên (tên chứa dấu thời gian nên sắp xếp theo chữ = theo thời gian).
  newest_pre() { ls -1 "$BACKUP_DIR"/sotd-db-*-pre.dump 2>/dev/null | sort | tail -n 1 || true; }
  PRE_BEFORE="$(newest_pre)"
  "$REL/deploy/backup.sh" pre || die "Sao lưu trước deploy lỗi — dừng, chưa thay đổi gì."
  PRE_DUMP="$(newest_pre)"
  [ -n "$PRE_DUMP" ] && [ "$PRE_DUMP" != "$PRE_BEFORE" ] \
    || die "Không tìm thấy bản -pre vừa tạo — dừng, chưa thay đổi gì."
  log "Bản trước deploy: $(basename "$PRE_DUMP")"
fi

# 2. Gắn tag image cũ để rollback
HAD_PREV=0
for img in sotd-api sotd-web; do
  if docker image inspect "$img:latest" > /dev/null 2>&1; then
    docker tag "$img:latest" "$img:prev"
    HAD_PREV=1
  fi
done

db_psql() { compose exec -T db psql -U sotd -d sotd -tAc "$1" 2>/dev/null | tr -d '[:space:]'; }
applied_migrations() { db_psql 'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL'; }
failed_migrations() { db_psql 'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL'; }

# Chờ API (trong container) khỏe: tối đa $1 lần, mỗi lần cách 2 giây.
health_gate() {
  local n="${1:-45}" i
  for i in $(seq 1 "$n"); do
    if compose exec -T api curl -fsS http://127.0.0.1:3000/api/v1/health > /dev/null 2>&1; then return 0; fi
    sleep 2
  done
  return 1
}

# Kiểm tra qua Caddy (đường người dùng thật đi): HTTPS trang chủ + /api/v1/health, tối đa $1 lần x 3 giây.
# Trả 0 = khỏe; 2 = HTTPS chưa dùng được nhưng Caddy+API trả lời khi bỏ qua chứng chỉ (-k: lỗi chứng chỉ,
# không phải lỗi bản phát hành, quay lại cũng không sửa được); 1 = hỏng.
edge_site_domain() {
  local d
  d="$(grep -E '^SITE_DOMAIN=' "$SOTD_ENV" | head -n 1 | cut -d= -f2- | tr -d "'\"\r" || true)"
  printf '%s' "${d:-quangninhedu.com}"
}
edge_probe() { # edge_probe <cờ curl thêm>
  local dom path
  dom="$(edge_site_domain)"
  for path in / /api/v1/health; do
    curl -fsS $1 --max-time 8 -o /dev/null --resolve "$dom:443:127.0.0.1" "https://$dom$path" > /dev/null 2>&1 || return 1
  done
}
edge_gate() {
  local n="${1:-20}" i
  command -v curl > /dev/null || { log "Không có curl trên VPS — bỏ qua kiểm tra qua Caddy."; return 0; }
  for i in $(seq 1 "$n"); do
    if edge_probe ""; then return 0; fi
    sleep 3
  done
  if edge_probe "-k"; then return 2; fi
  return 1
}

# Khôi phục DB từ bản -pre (như restore.sh, không hỏi). Trả 0 nếu xong.
restore_pre_db() {
  compose up -d --wait db || return 1
  compose exec -T db psql -U sotd -d postgres -v ON_ERROR_STOP=1 \
    -c 'DROP DATABASE IF EXISTS sotd WITH (FORCE)' -c 'CREATE DATABASE sotd' || return 1
  compose exec -T db pg_restore -U sotd -d sotd --no-owner --exit-on-error < "$PRE_DUMP" || return 1
}

rollback() {
  log "THẤT BẠI — quay về bản cũ."
  COMPOSE_DIR="$PREV_COMPOSE_DIR"
  # Migration có thể đã đổi schema: code cũ chạy trên schema mới (health chỉ SELECT 1 nên không báo lỗi).
  # Khôi phục DB từ bản -pre khi số migration đã áp thay đổi, có migration dở dang, hoặc không đọc được.
  NEED_RESTORE=0
  if [ "$MIG_STARTED" = 1 ]; then
    if [ -z "$PRE_DUMP" ]; then
      log "Không có bản -pre (lần cài đầu) — bỏ qua khôi phục DB."
    else
      MIG_AFTER="$(applied_migrations || true)"; MIG_FAILED="$(failed_migrations || true)"
      if [ -z "$MIG_BEFORE" ] || [ -z "$MIG_AFTER" ] || [ "$MIG_AFTER" != "$MIG_BEFORE" ] || [ "${MIG_FAILED:-0}" != 0 ]; then
        NEED_RESTORE=1
        log "Migration đã đổi DB (trước: ${MIG_BEFORE:-?}, sau: ${MIG_AFTER:-?}, dở dang: ${MIG_FAILED:-?}) — khôi phục từ $(basename "$PRE_DUMP")."
      else
        log "Migration chưa đổi DB ($MIG_BEFORE bản đã áp) — không cần khôi phục DB."
      fi
    fi
  fi
  RB_OK=1
  if [ "$NEED_RESTORE" = 1 ]; then
    compose stop web api || true
    if restore_pre_db; then
      log "Đã khôi phục DB về trạng thái trước deploy (dữ liệu ghi sau lúc sao lưu -pre bị mất)."
    else
      RB_OK=0
      log "KHÔI PHỤC DB LỖI — KHÔNG khởi động code cũ trên DB lỗi. Làm tay: $PREV_COMPOSE_DIR/deploy/restore.sh $PRE_DUMP"
    fi
  fi
  if [ "$RB_OK" = 1 ] && [ "$HAD_PREV" = 1 ]; then
    for img in sotd-api sotd-web; do docker tag "$img:prev" "$img:latest" 2>/dev/null || true; done
    net_sync || true
    compose up -d --no-build --remove-orphans db api web || RB_OK=0
    # Bản cũ có converter thì bật lại (bản trước D-128 không có dịch vụ này).
    if compose config --services 2>/dev/null | grep -qx converter; then compose up -d --no-build converter || true; fi
    if [ "$RB_OK" = 1 ] && health_gate 30 && { rc=0; edge_gate 10 || rc=$?; [ "$rc" != 1 ]; }; then
      log "ROLLBACK KHỎE: bản cũ chạy lại bình thường (API + Caddy)."
    else
      RB_OK=0
      log "ROLLBACK KHÔNG KHỎE: bản cũ chưa trả lời health — xem log và xử lý tay."
    fi
  fi
  rm -rf "$REL"
  rm -f "$TARBALL"
  cat >&2 <<MSG
Deploy thất bại (rollback $([ "$RB_OK" = 1 ] && echo khỏe || echo KHÔNG khỏe)). Nếu cần quay DB về trước deploy:
  $SOTD_HOME/app/deploy/restore.sh ${PRE_DUMP:-$BACKUP_DIR/<sotd-db-...-pre.dump mới nhất>}
Xem log:  docker compose -p sotd logs --tail 100 api web
MSG
  exit 1
}

# 3. Build, migrate, khởi động (dùng compose của bản mới)
COMPOSE_DIR="$REL"
# Kéo bản vá mới của image Postgres (best-effort; mạng lỗi thì dùng bản đang có). Chỉ đổi minor trong 17.x.
compose pull db || log "Không kéo được image db — dùng bản hiện có."
# Bộ chuyển đổi Office (D-128): kéo TRƯỚC migration; lỗi thì chỉ cảnh báo, không được làm hỏng bản deploy.
compose pull converter || log "CẢNH BÁO: không kéo được image converter — dùng bản hiện có nếu có."
log "Build image (vài phút, --pull cập nhật image nền node/caddy để nhận bản vá bảo mật)"
compose build --pull || rollback
net_sync || rollback
compose up -d --wait db || rollback
MIG_BEFORE="$(applied_migrations || true)"
MIG_STARTED=1
log "Chạy migration (đã áp trước đó: ${MIG_BEFORE:-không đọc được})"
compose run --rm api pnpm -s db:deploy || rollback
log "Khởi động"
compose up -d --remove-orphans db api web || rollback
# Tách riêng: converter không chạy được thì web vẫn lên, tệp Office chờ chuyển.
compose up -d converter \
  || log "CẢNH BÁO: converter chưa chạy — xem Word/Excel/PowerPoint tạm chờ. Xem: docker compose -p sotd logs converter"

# 4. Chờ API khỏe tối đa 90 giây
health_gate 45 || rollback
log "API khỏe."

# 4b. Web (Caddy): cấu hình hợp lệ và container vẫn chạy sau vài giây (không lặp khởi động lại)
compose exec -T web caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile > /dev/null 2>&1 \
  || { log "Caddyfile không hợp lệ."; rollback; }
sleep 5
compose ps --status running --services | grep -qx web || { log "Container web không chạy."; rollback; }
log "Web khỏe."

# 4c. Qua Caddy thật (chờ chứng chỉ/khởi động tới ~60 giây): trang chủ + /api/v1/health qua HTTPS
rc=0; edge_gate 20 || rc=$?
case "$rc" in
  0) log "Caddy khỏe: https://$(edge_site_domain)/ và /api/v1/health trả 200." ;;
  2) log "CẢNH BÁO: Caddy phục vụ được nhưng chứng chỉ HTTPS chưa hợp lệ (DNS/Let's Encrypt?) — xem: docker compose -p sotd logs web. Không quay lại vì lỗi này không do bản mới." ;;
  *)
    if [ "$HAD_PREV" = 0 ]; then
      log "CẢNH BÁO: lần cài đầu, Caddy chưa trả lời qua HTTPS (DNS chưa trỏ?) — giữ nguyên, kiểm tra: docker compose -p sotd logs web."
    else
      log "Caddy không trả lời đúng qua HTTPS."; rollback
    fi ;;
esac

# 5. Chuyển liên kết app -> bản mới (đổi tên nguyên tử), dọn dẹp, giữ 5 release
ln -sfn "$REL" "$SOTD_HOME/app.new"
mv -T "$SOTD_HOME/app.new" "$SOTD_HOME/app"
# shellcheck disable=SC2012
ls -1dt "$SOTD_HOME"/releases/*/ 2>/dev/null | tail -n +6 | xargs -r rm -rf --
rm -f "$TARBALL"
docker image prune -f > /dev/null
docker builder prune -f --filter until=168h > /dev/null || true
log "Hoàn tất triển khai $TS"
