#!/usr/bin/env bash
# Tạo /srv/sotd/.env lần đầu. Không ghi đè nếu đã có (trừ khi thêm --force).
# Mật khẩu nhập qua prompt ẩn, không in ra màn hình.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

FORCE=0; [ "${1:-}" = "--force" ] && FORCE=1
if [ -f "$SOTD_ENV" ] && [ "$FORCE" = 0 ]; then
  die "$SOTD_ENV đã tồn tại. Chỉ dùng --force khi CHƯA có dữ liệu: mật khẩu DB mới không áp vào DB cũ (API sẽ không vào được DB) và mọi phiên đăng nhập, liên kết file cũ mất hiệu lực."
fi
command -v openssl > /dev/null || die "Cần cài openssl"

ask() { # ask <biến> <câu hỏi> [mặc định]
  local v
  read -r -p "$2${3:+ [$3]}: " v
  printf -v "$1" '%s' "${v:-${3:-}}"
}
ask_secret() { # ask_secret <biến> <câu hỏi>
  local a b
  while true; do
    read -r -s -p "$2 (>= 8 ký tự): " a; echo
    read -r -s -p "Nhập lại: " b; echo
    [ "$a" = "$b" ] || { echo "Không khớp, nhập lại."; continue; }
    [ "${#a}" -ge 8 ] || { echo "Quá ngắn."; continue; }
    case "$a" in *"'"*|*'#'*|*'"'*|*'\'*) echo "Không dùng các ký tự ' \" # \\ trong mật khẩu."; continue;; esac
    printf -v "$1" '%s' "$a"; return
  done
}

ask DOMAIN "Tên miền" "quangninhedu.com"
ask ACME_EMAIL "Email nhận thông báo chứng chỉ HTTPS" "thongbao@$DOMAIN"
ask ADMIN_EMAIL "Email tài khoản Quản trị"
ask_secret ADMIN_PASS "Mật khẩu Quản trị"
ask PRINCIPAL_EMAIL "Email tài khoản Hiệu trưởng"
ask_secret PRINCIPAL_PASS "Mật khẩu Hiệu trưởng"
ask_secret DEMO_PASS "Mật khẩu chung cho tài khoản mẫu (demo)"

echo "Đăng nhập bằng Google (tùy chọn, hướng dẫn: docs/DEPLOY.md 'Bật đăng nhập bằng Google'). Để trống = tắt nút Google."
ask GOOGLE_CLIENT_ID "GOOGLE_CLIENT_ID (để trống nếu chưa có)" ""
GOOGLE_CLIENT_SECRET=""
if [ -n "$GOOGLE_CLIENT_ID" ]; then
  read -r -s -p "GOOGLE_CLIENT_SECRET: " GOOGLE_CLIENT_SECRET; echo
  case "$GOOGLE_CLIENT_SECRET" in *"'"*|*'"'*|*'#'*|*'\'*|*' '*) die "GOOGLE_CLIENT_SECRET không được chứa khoảng trắng hoặc ký tự nháy, # hay gạch ngược";; esac
fi

echo "Trợ lý robot AI (tùy chọn, hướng dẫn: docs/DEPLOY.md 'Bật trợ lý robot AI'). Để trống = ẩn robot."
GEMINI_API_KEY=""
read -r -s -p "GEMINI_API_KEY (để trống nếu chưa có): " GEMINI_API_KEY; echo
case "$GEMINI_API_KEY" in *"'"*|*'"'*|*'#'*|*'\'*|*' '*) die "GEMINI_API_KEY không được chứa khoảng trắng hoặc ký tự nháy, # hay gạch ngược";; esac
ask ASSISTANT_AUDIENCE "Ai được dùng robot: staff (giáo viên/cán bộ đã đăng nhập) hay all (cả khách và học sinh; Gemini yêu cầu từ 18 tuổi)" staff
case "$ASSISTANT_AUDIENCE" in staff|all) ;; *) die "ASSISTANT_AUDIENCE chỉ nhận staff hoặc all";; esac

PGPASS="$(openssl rand -hex 24)"
umask 077
mkdir -p "$SOTD_HOME"
cat > "$SOTD_ENV" <<ENVEOF
NODE_ENV=production
PORT=3000
SITE_DOMAIN=$DOMAIN
ACME_EMAIL=$ACME_EMAIL
APP_ORIGIN=https://$DOMAIN
APP_UID=$(id -u)
APP_GID=$(id -g)
SESSION_COOKIE_SECURE=true
TRUST_PROXY=true

POSTGRES_PASSWORD=$PGPASS
DATABASE_URL=postgresql://sotd:$PGPASS@db:5432/sotd

OTP_SECRET=$(openssl rand -hex 32)
FILE_URL_SECRET=$(openssl rand -hex 32)

# SMTP: production bắt buộc có SMTP_HOST. Giá trị dưới là chỗ giữ chỗ — điền thật khi có hộp thư (docs/DEPLOY.md).
SMTP_HOST=smtp.chua-cau-hinh.invalid
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
MAIL_FROM="PTDT nội trú THCS và THPT TP Quảng Ninh <thongbao@$DOMAIN>"

# Web Push: dán đầu ra của  docker compose run --rm api pnpm -s push:keys  vào đây
# VAPID_PUBLIC_KEY=
# VAPID_PRIVATE_KEY=
# VAPID_SUBJECT=mailto:thongbao@$DOMAIN

# Đăng nhập bằng Google: để trống = ẩn nút Google (docs/DEPLOY.md)
GOOGLE_CLIENT_ID=$GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET=$GOOGLE_CLIENT_SECRET

# Trợ lý robot AI (Gemini): để trống = ẩn robot (docs/DEPLOY.md)
GEMINI_API_KEY=$GEMINI_API_KEY
GEMINI_MODEL=gemini-flash-lite-latest
ASSISTANT_DAILY_LIMIT=1000
# staff = chỉ giáo viên/cán bộ đã đăng nhập (mặc định, vì Gemini API yêu cầu từ 18 tuổi); all = cả khách và học sinh
ASSISTANT_AUDIENCE=$ASSISTANT_AUDIENCE

SEED_ADMIN_EMAIL='$ADMIN_EMAIL'
SEED_ADMIN_PASSWORD='$ADMIN_PASS'
SEED_PRINCIPAL_EMAIL='$PRINCIPAL_EMAIL'
SEED_PRINCIPAL_PASSWORD='$PRINCIPAL_PASS'
SEED_DEMO_PASSWORD='$DEMO_PASS'
# Bản thử: cho phép nạp dữ liệu mẫu. Xóa dòng này (hoặc chạy reset-data.sh) khi dùng thật.
ALLOW_DEMO_IN_PRODUCTION=true
ENVEOF
chmod 600 "$SOTD_ENV"
echo "Đã tạo $SOTD_ENV (chmod 600). Bước tiếp theo: điền SMTP_* và VAPID_* (và GOOGLE_* nếu chưa nhập), rồi chạy deploy.ps1; sau lần deploy đầu chạy bash $SOTD_HOME/app/deploy/seed.sh [demo] (tạo tài khoản rồi tự xóa mật khẩu SEED_* khỏi .env)."
