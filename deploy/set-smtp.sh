#!/usr/bin/env bash
# Điền cấu hình gửi thư (SMTP) vào /srv/sotd/.env. Mật khẩu nhập qua prompt ẩn, không in ra màn hình.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"
[ -f "$SOTD_ENV" ] || die "Chưa có $SOTD_ENV — chạy setup-env.sh trước."

DOMAIN="$(grep -E '^SITE_DOMAIN=' "$SOTD_ENV" | cut -d= -f2-)"
read -r -p "Máy chủ SMTP [mail.$DOMAIN]: " HOST; HOST="${HOST:-mail.$DOMAIN}"
read -r -p "Cổng SMTP (465 = SSL) [465]: " PORT; PORT="${PORT:-465}"
read -r -p "Tài khoản SMTP [thongbao@$DOMAIN]: " USER_; USER_="${USER_:-thongbao@$DOMAIN}"
while true; do
  read -r -s -p "Mật khẩu hộp thư $USER_: " PASS; echo
  [ -n "$PASS" ] || { echo "Không được để trống."; continue; }
  case "$PASS" in *"'"*|*'#'*|*'"'*|*'\'*) echo "Mật khẩu có ký tự ' \" # \\ — hãy đặt lại mật khẩu hộp thư khác."; continue;; esac
  break
done

for v in "$HOST" "$PORT" "$USER_"; do
  case "$v" in *"'"*|*'"'*|*'#'*|*'\'*|*'$'*|*' '*) die "Giá trị '$v' có ký tự không hợp lệ.";; esac
done

umask 077
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
grep -vE '^(SMTP_HOST|SMTP_PORT|SMTP_USER|SMTP_PASS)=' "$SOTD_ENV" > "$tmp" || true
{
  echo "SMTP_HOST='$HOST'"
  echo "SMTP_PORT='$PORT'"
  echo "SMTP_USER='$USER_'"
  echo "SMTP_PASS='$PASS'"
} >> "$tmp"
cat "$tmp" > "$SOTD_ENV"
chmod 600 "$SOTD_ENV"
echo "Đã lưu cấu hình SMTP ($HOST:$PORT, $USER_) vào $SOTD_ENV."
