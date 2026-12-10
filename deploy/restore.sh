#!/usr/bin/env bash
# Khôi phục từ một bản sao lưu.
#   restore.sh <sotd-db-....dump>              khôi phục thật (ghi đè DB + files), hỏi xác nhận
#   restore.sh --test <sotd-db-....dump>       chỉ nạp vào DB tạm sotd_restore_test để thử, rồi xóa; không đụng dữ liệu thật
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

TEST=0
if [ "${1:-}" = "--test" ]; then TEST=1; shift; fi
DUMP="${1:-}"
[ -n "$DUMP" ] && [ -f "$DUMP" ] || die "Cách dùng: restore.sh [--test] <đường dẫn sotd-db-*.dump>"
DUMP="$(readlink -f "$DUMP")"
STAMP="$(basename "$DUMP" | sed -E 's/^sotd-db-(.*)\.dump$/\1/')"
FILES_ARCHIVE="$(dirname "$DUMP")/sotd-files-$STAMP.tar.gz"

if [ "$TEST" = 1 ]; then
  log "Thử khôi phục vào DB tạm sotd_restore_test"
  compose exec -T db psql -U sotd -d postgres -v ON_ERROR_STOP=1 -c 'DROP DATABASE IF EXISTS sotd_restore_test' -c 'CREATE DATABASE sotd_restore_test'
  compose exec -T db pg_restore -U sotd -d sotd_restore_test --no-owner < "$DUMP"
  compose exec -T db psql -U sotd -d sotd_restore_test -tAc 'SELECT count(*) AS users FROM "User"'
  compose exec -T db psql -U sotd -d postgres -c 'DROP DATABASE sotd_restore_test'
  [ -f "$FILES_ARCHIVE" ] && tar -tzf "$FILES_ARCHIVE" > /dev/null && log "Gói files đọc được: $(basename "$FILES_ARCHIVE")"
  log "Thử khôi phục THÀNH CÔNG (dữ liệu thật không bị đụng)."
  exit 0
fi

echo "CẢNH BÁO: toàn bộ dữ liệu hiện tại (DB + files) sẽ bị thay bằng bản $STAMP."
read -r -p 'Gõ KHOI PHUC để tiếp tục: ' ANSWER
[ "$ANSWER" = "KHOI PHUC" ] || die "Đã hủy."

log "Sao lưu trạng thái hiện tại trước khi khôi phục"
"$(dirname "${BASH_SOURCE[0]}")/backup.sh"

log "Dừng api và web"
compose stop web api
compose exec -T db psql -U sotd -d postgres -v ON_ERROR_STOP=1 -c 'DROP DATABASE IF EXISTS sotd WITH (FORCE)' -c 'CREATE DATABASE sotd'
compose exec -T db pg_restore -U sotd -d sotd --no-owner < "$DUMP"
if [ -f "$FILES_ARCHIVE" ]; then
  OLD="$FILES_DIR.before-restore-$(date +%Y%m%d-%H%M%S)"
  mv "$FILES_DIR" "$OLD" && mkdir -p "$FILES_DIR"
  tar -xzf "$FILES_ARCHIVE" -C "$FILES_DIR"
  log "Files cũ giữ ở $OLD (xóa tay khi chắc chắn)"
else
  log "Không thấy $FILES_ARCHIVE — chỉ khôi phục DB, giữ nguyên files hiện tại"
fi
compose up -d
log "Khôi phục xong."
