#!/usr/bin/env bash
# Tạo tài khoản Quản trị/Hiệu trưởng (và dữ liệu mẫu nếu thêm `demo`) từ SEED_* trong .env,
# rồi XÓA mật khẩu SEED_* khỏi .env để chúng không nằm lại trong container API.
#   seed.sh          Quản trị + Hiệu trưởng
#   seed.sh demo     thêm dữ liệu mẫu (cần ALLOW_DEMO_IN_PRODUCTION=true trong .env)
# Mật khẩu đang rỗng trong .env (đã xóa lần trước) thì script hỏi lại (nhập ẩn).
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"
[ -f "$SOTD_ENV" ] || die "Chưa có $SOTD_ENV — chạy setup-env.sh trước."
DEMO=0
case "${1:-}" in "") ;; demo) DEMO=1 ;; *) die "Cách dùng: seed.sh [demo]" ;; esac
take_lock

ensure_seed_secret SEED_ADMIN_PASSWORD "Mật khẩu Quản trị"
ensure_seed_secret SEED_PRINCIPAL_PASSWORD "Mật khẩu Hiệu trưởng"
[ "$DEMO" = 1 ] && ensure_seed_secret SEED_DEMO_PASSWORD "Mật khẩu chung cho tài khoản mẫu"

compose run --rm api pnpm -s db:seed
[ "$DEMO" = 1 ] && compose run --rm api pnpm -s db:seed-demo
blank_seed_secrets
