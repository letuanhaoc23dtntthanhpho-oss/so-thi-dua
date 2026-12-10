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
take_lock
mkdir -p "$BACKUP_DIR"
LOG="$BACKUP_DIR/backup.log"
exec > >(tee -a "$LOG") 2>&1

TS="$(date +%Y%m%d-%H%M%S)"
DB_OUT="$BACKUP_DIR/sotd-db-$TS$SUFFIX.dump"
FILES_OUT="$BACKUP_DIR/sotd-files-$TS$SUFFIX.tar.gz"
trap 'rm -f "$DB_OUT.part" "$FILES_OUT.part"' EXIT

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
  ls -1t "$BACKUP_DIR"/$1 2>/dev/null | tail -n +$(( $2 + 1 )) | xargs -r rm -f --
}
prune 'sotd-db-????????-??????.dump' 14
prune 'sotd-files-????????-??????.tar.gz' 14
prune 'sotd-db-*-pre.dump' 10
prune 'sotd-files-*-pre.tar.gz' 10
log "Đã dọn bản cũ (hằng đêm giữ 14, trước-deploy giữ 10)"
