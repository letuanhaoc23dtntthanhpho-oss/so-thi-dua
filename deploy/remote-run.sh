#!/usr/bin/env bash
# Chạy TRÊN VPS bởi deploy.ps1:  remote-run.sh <release.tar.gz>
# Chạy remote-deploy.sh TÁCH khỏi phiên ssh (rớt mạng giữa chừng thì deploy vẫn chạy tiếp trên VPS),
# đồng thời in log ra màn hình cho tới khi xong và trả về đúng mã thoát.
set -uo pipefail
TARBALL="${1:?Cách dùng: remote-run.sh <release.tar.gz>}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG="${TARBALL%.tar.gz}.log"
RC="${TARBALL%.tar.gz}.rc"
rm -f "$RC"
: > "$LOG"

setsid -w nohup bash -c 'bash "$0" "$1" > "$2" 2>&1; echo $? > "$3"' \
  "$DIR/remote-deploy.sh" "$TARBALL" "$LOG" "$RC" < /dev/null > /dev/null 2>&1 &
PID=$!
echo "Deploy đang chạy trên VPS (log: $LOG). Rớt mạng thì xem lại bằng: tail -f $LOG"
tail --pid="$PID" -n +1 -f "$LOG"
[ -f "$RC" ] || { echo "Không đọc được kết quả — xem $LOG"; exit 1; }
exit "$(cat "$RC")"
