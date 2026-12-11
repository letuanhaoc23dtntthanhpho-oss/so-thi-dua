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
  take_lock
  # Kiểm tra file files TRƯỚC (rẻ nhất); thiếu hoặc hỏng thì thử khôi phục không có giá trị -> dừng.
  [ -f "$FILES_ARCHIVE" ] || die "Thiếu $FILES_ARCHIVE — bản sao lưu không đầy đủ."
  tar -tzf "$FILES_ARCHIVE" > /dev/null || die "File files hỏng (tar -tzf lỗi): $FILES_ARCHIVE"
  log "Thử khôi phục vào DB tạm sotd_restore_test"
  compose exec -T db psql -U sotd -d postgres -v ON_ERROR_STOP=1 -c 'DROP DATABASE IF EXISTS sotd_restore_test' -c 'CREATE DATABASE sotd_restore_test'
  compose exec -T db pg_restore -U sotd -d sotd_restore_test --no-owner < "$DUMP"
  compose exec -T db psql -U sotd -d sotd_restore_test -tAc 'SELECT count(*) AS users FROM "User"'
  compose exec -T db psql -U sotd -d postgres -c 'DROP DATABASE sotd_restore_test'
  log "Gói files đọc được: $(basename "$FILES_ARCHIVE")"
  log "Thử khôi phục THÀNH CÔNG (dữ liệu thật không bị đụng)."
  exit 0
fi

echo "CẢNH BÁO: toàn bộ dữ liệu hiện tại (DB + files) sẽ bị thay bằng bản $STAMP."
read -r -p 'Gõ KHOI PHUC để tiếp tục: ' ANSWER
[ "$ANSWER" = "KHOI PHUC" ] || die "Đã hủy."
take_lock

log "Sao lưu trạng thái hiện tại trước khi khôi phục"
"$(dirname "${BASH_SOURCE[0]}")/backup.sh" pre
# shellcheck disable=SC2012
PRE="$(ls -1t "$BACKUP_DIR"/sotd-db-*-pre.dump | head -n 1)"

# Dùng trap EXIT, không dùng ERR: lỗi trong hàm compose() không kích hoạt trap ERR khi set -e.
RESTORE_DONE=0
on_fail() {
  [ "$RESTORE_DONE" = 1 ] && return 0
  cat >&2 <<MSG
LỖI: khôi phục dừng giữa chừng — web và api đang TẮT, DB có thể dở dang.
Dữ liệu ngay trước khi khôi phục đã lưu ở:
  $PRE
Xem lỗi ở trên, rồi chạy lại một trong hai lệnh:
  $0 <bản muốn khôi phục>    # thử lại
  $0 $PRE    # quay về đúng trạng thái trước khi khôi phục
MSG
}
trap on_fail EXIT

log "Dừng api và web"
compose stop web api
compose exec -T db psql -U sotd -d postgres -v ON_ERROR_STOP=1 -c 'DROP DATABASE IF EXISTS sotd WITH (FORCE)' -c 'CREATE DATABASE sotd'
compose exec -T db pg_restore -U sotd -d sotd --no-owner --exit-on-error < "$DUMP"
if [ -f "$FILES_ARCHIVE" ]; then
  OLD="$FILES_DIR.before-restore-$(date +%Y%m%d-%H%M%S)"
  mv "$FILES_DIR" "$OLD" && mkdir -p "$FILES_DIR"
  tar -xzf "$FILES_ARCHIVE" -C "$FILES_DIR"
  log "Files cũ giữ ở $OLD (xóa tay khi chắc chắn)"
else
  log "Không thấy $FILES_ARCHIVE — chỉ khôi phục DB, giữ nguyên files hiện tại"
fi
# Bản sao lưu cũ có thể thiếu migration của image đang chạy: đưa schema lên đúng phiên bản trước khi bật api.
log "Áp migration cho schema của image đang chạy"
compose run --rm api pnpm -s db:deploy
compose up -d
RESTORE_DONE=1
log "Khôi phục xong."
