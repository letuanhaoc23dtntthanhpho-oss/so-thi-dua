#!/usr/bin/env bash
# Sao lưu: pg_dump (-Fc) + nén thư mục files.
#   backup.sh        bản hằng đêm (cron) — giữ 14 bản, tức 14 ngày
#   backup.sh pre    bản trước deploy/khôi phục — tên có đuôi -pre, giữ 10 bản riêng,
#                    nên deploy nhiều lần không đẩy bản hằng đêm ra ngoài
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"
umask 077
case "${1:-}" in
  "") SUFFIX="" ;;
  pre) SUFFIX="-pre" ;;
  *) die "Cách dùng: backup.sh [pre]" ;;
esac
mkdir -p "$BACKUP_DIR"
LOG="$BACKUP_DIR/backup.log"
TS="$(date +%Y%m%d-%H%M%S)"
DB_OUT="$BACKUP_DIR/sotd-db-$TS$SUFFIX.dump"
FILES_OUT="$BACKUP_DIR/sotd-files-$TS$SUFFIX.tar.gz"

# Thoát với mã khác 0: ghi LAST_FAILED (để cron/giám sát thấy) và gửi thư cho Quản trị viên (cố gắng hết sức).
# Thoát thành công: xóa LAST_FAILED.
on_exit() {
  local rc=$?
  rm -f "$DB_OUT.part" "$FILES_OUT.part"
  if [ "$rc" -eq 0 ]; then
    rm -f "$BACKUP_DIR/LAST_FAILED"
    return 0
  fi
  local subject body
  subject="[Sổ Thi Đua] Sao lưu$SUFFIX THẤT BẠI"
  body="Sao lưu$SUFFIX lỗi (mã $rc) lúc $(date '+%F %T') trên $(hostname).
Mấy dòng log cuối:
$(tail -n 8 "$LOG" 2>/dev/null || true)"
  printf '%s\n%s\n' "$(date '+%F %T')" "$body" > "$BACKUP_DIR/LAST_FAILED" 2>/dev/null || true
  # Cần DB + SMTP chạy được; lỗi thì bỏ qua (không che mã lỗi gốc).
  timeout 90 docker compose -p sotd --env-file "$SOTD_ENV" -f "$COMPOSE_DIR/docker-compose.prod.yml" \
    run --rm -T api pnpm -s notify:admins "$subject" "$body" > /dev/null 2>&1 || true
  return 0
}
trap on_exit EXIT

take_lock
exec > >(tee -a "$LOG") 2>&1

# Kiểm tra dung lượng trống: cần >= 2 x (bản DB hằng đêm gần nhất + thư mục files), tối thiểu 1 GB.
# shellcheck disable=SC2012
LAST_DB="$(ls -1t "$BACKUP_DIR"/sotd-db-????????-??????.dump 2>/dev/null | head -n 1 || true)"
LAST_DB_KB=0; [ -n "$LAST_DB" ] && LAST_DB_KB=$(( $(stat -c %s "$LAST_DB") / 1024 ))
FILES_KB="$(du -sk "$FILES_DIR" 2>/dev/null | cut -f1)"; FILES_KB="${FILES_KB:-0}"
NEED_KB=$(( 2 * (LAST_DB_KB + FILES_KB) )); [ "$NEED_KB" -ge 1048576 ] || NEED_KB=1048576
AVAIL_KB="$(df -Pk "$BACKUP_DIR" | awk 'NR==2 {print $4}')"
[ "${AVAIL_KB:-0}" -ge "$NEED_KB" ] \
  || die "Không đủ dung lượng trống cho sao lưu: còn $(( AVAIL_KB / 1024 )) MB, cần ít nhất $(( NEED_KB / 1024 )) MB (2 x [bản DB gần nhất + files], tối thiểu 1 GB). Dọn $BACKUP_DIR hoặc mở rộng đĩa."

log "Bắt đầu sao lưu $TS$SUFFIX"
compose exec -T db pg_dump -U sotd -Fc sotd > "$DB_OUT.part"
[ -s "$DB_OUT.part" ] || die "File dump rỗng"
mv "$DB_OUT.part" "$DB_OUT"
# tar trả mã 1 khi có file đổi trong lúc đọc (vd đang có người tải lên) — bản nén vẫn dùng được.
rc=0; tar -czf "$FILES_OUT.part" -C "$FILES_DIR" . || rc=$?
[ "$rc" -le 1 ] || die "Nén thư mục files lỗi (mã $rc)"
mv "$FILES_OUT.part" "$FILES_OUT"
log "Xong: $(basename "$DB_OUT") ($(du -h "$DB_OUT" | cut -f1)), $(basename "$FILES_OUT") ($(du -h "$FILES_OUT" | cut -f1))"

prune() { # prune <mẫu tên> <số bản giữ>
  # shellcheck disable=SC2012,SC2086
  ls -1t "$BACKUP_DIR"/$1 2>/dev/null | tail -n +$(( $2 + 1 )) | xargs -r rm -f -- || true
}
# DB nhỏ nên giữ nhiều; gói files lớn nên giữ ít (tiết kiệm đĩa).
prune 'sotd-db-????????-??????.dump' 14
prune 'sotd-files-????????-??????.tar.gz' 3
prune 'sotd-db-*-pre.dump' 10
prune 'sotd-files-*-pre.tar.gz' 2
log "Đã dọn bản cũ (hằng đêm: 14 DB + 3 files; trước-deploy: 10 DB + 2 files)"
