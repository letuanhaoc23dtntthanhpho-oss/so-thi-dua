#!/usr/bin/env bash
# Cài cron sao lưu 02:00 giờ VN cho user hiện tại (chạy lại nhiều lần vẫn an toàn).
# Job dọn dữ liệu (retention) đã có lịch trong chính API (00:30 hằng ngày) nên không cần cron riêng.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"
MARK='# sotd-backup'
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
crontab -l 2>/dev/null | grep -v "$MARK" | grep -v '^CRON_TZ=' > "$TMP" || true
{
  cat "$TMP"
  echo 'CRON_TZ=Asia/Ho_Chi_Minh'
  echo "0 2 * * * $SOTD_HOME/app/deploy/backup.sh >> $BACKUP_DIR/cron.log 2>&1 $MARK"
} | crontab -
log "Đã cài cron:"
crontab -l | grep -E 'CRON_TZ|sotd-backup'
