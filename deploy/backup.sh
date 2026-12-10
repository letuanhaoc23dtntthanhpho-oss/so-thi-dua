#!/usr/bin/env bash
# Sao lưu: pg_dump (-Fc) + nén thư mục files. Giữ 14 bản gần nhất. Dùng bởi cron và remote-deploy.sh.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"
umask 077
mkdir -p "$BACKUP_DIR"
LOG="$BACKUP_DIR/backup.log"
exec > >(tee -a "$LOG") 2>&1

TS="$(date +%Y%m%d-%H%M%S)"
DB_OUT="$BACKUP_DIR/sotd-db-$TS.dump"
FILES_OUT="$BACKUP_DIR/sotd-files-$TS.tar.gz"
trap 'rm -f "$DB_OUT.part" "$FILES_OUT.part"' EXIT

log "Bắt đầu sao lưu $TS"
compose exec -T db pg_dump -U sotd -Fc sotd > "$DB_OUT.part"
[ -s "$DB_OUT.part" ] || die "File dump rỗng"
mv "$DB_OUT.part" "$DB_OUT"
tar -czf "$FILES_OUT.part" -C "$FILES_DIR" .
mv "$FILES_OUT.part" "$FILES_OUT"
log "Xong: $(basename "$DB_OUT") ($(du -h "$DB_OUT" | cut -f1)), $(basename "$FILES_OUT") ($(du -h "$FILES_OUT" | cut -f1))"

# Giữ 14 bản gần nhất mỗi loại
for pattern in 'sotd-db-*.dump' 'sotd-files-*.tar.gz'; do
  # shellcheck disable=SC2012
  ls -1t "$BACKUP_DIR"/$pattern 2>/dev/null | tail -n +15 | xargs -r rm -f --
done
log "Đã dọn bản cũ (giữ 14)"
