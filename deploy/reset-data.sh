#!/usr/bin/env bash
# Xóa sạch dữ liệu (DB + files) để chuyển từ bản demo sang dùng thật.
# Sau đó chạy migrate và db:seed để tạo lại Quản trị/Hiệu trưởng từ SEED_* trong .env.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

echo "CẢNH BÁO: XÓA TOÀN BỘ dữ liệu (cơ sở dữ liệu và tệp đính kèm). Sẽ tự sao lưu trước."
read -r -p 'Gõ XOA SACH để tiếp tục: ' ANSWER
[ "$ANSWER" = "XOA SACH" ] || die "Đã hủy."

"$(dirname "${BASH_SOURCE[0]}")/backup.sh"

log "Dừng api và web"
compose stop web api
compose exec -T db psql -U sotd -d postgres -v ON_ERROR_STOP=1 -c 'DROP DATABASE IF EXISTS sotd WITH (FORCE)' -c 'CREATE DATABASE sotd'
find "$FILES_DIR" -mindepth 1 -delete

# Tắt cho phép demo để không vô tình nạp lại dữ liệu mẫu
sed -i '/^ALLOW_DEMO_IN_PRODUCTION=/d' "$SOTD_ENV"

log "Tạo lại cấu trúc bảng và tài khoản Quản trị/Hiệu trưởng"
compose run --rm api pnpm -s db:deploy
compose run --rm api pnpm -s db:seed
compose up -d
log "Xong. Đăng nhập bằng tài khoản Quản trị đã khai khi chạy setup-env.sh."
