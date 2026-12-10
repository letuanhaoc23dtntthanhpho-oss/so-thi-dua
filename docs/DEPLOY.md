# Triển khai lên VPS

Áp dụng D-25, D-112..D-115. Chuẩn bị VPS, DNS, Docker xem [`VPS_SETUP.md`](VPS_SETUP.md). Tài liệu này **không** chứa địa chỉ máy chủ thật: các giá trị đó nằm trong file cục bộ `deploy/.deploy.local.ps1` (bị `.gitignore`).

## 1. Kiến trúc

```
Internet ──80/443──> web (Caddy: HTTPS tự động, phục vụ web tĩnh, proxy /api/*)
                        └──> api (Fastify, cổng 3000, chỉ trong mạng Docker)
                                └──> db (Postgres 17, volume pgdata, không mở cổng)
```

Trên VPS (`/srv/sotd/`):

| Đường dẫn   | Nội dung                                                                        |
| ----------- | ------------------------------------------------------------------------------- |
| `app`       | liên kết tới bản đang chạy (`releases/<thời điểm>`)                             |
| `releases/` | 5 bản gần nhất (mã nguồn dùng để build)                                         |
| `.env`      | cấu hình + bí mật, `chmod 600`, chỉ nằm trên VPS                                |
| `files/`    | kho file (`STORAGE_DIR`, D-23)                                                  |
| `backups/`  | sao lưu hằng đêm (giữ 14 bản) + bản trước deploy/khôi phục `*-pre` (giữ 10 bản) |
| `caddy/`    | dữ liệu chứng chỉ HTTPS                                                         |

Image: `sotd-api` (`apps/api/Dockerfile`), `sotd-web` (`docker/web/Dockerfile`, Caddy + web đã build). Web gọi API bằng đường dẫn tương đối `/api/v1`, nên cùng tên miền là chạy được.

## 2. Lần đầu cài

1. Làm xong `VPS_SETUP.md` (DNS trỏ về VPS, Docker, thư mục `/srv/sotd`).
2. Trên máy bạn: sao chép `deploy/.deploy.local.example.ps1` thành `deploy/.deploy.local.ps1`, điền địa chỉ máy chủ, cổng, tài khoản và khóa SSH (file thật bị `.gitignore`, không đưa lên repo).
3. Chạy `.\deploy\deploy.ps1` một lần: nó đưa mã lên `/srv/sotd/incoming` rồi **dừng có chủ đích** với thông báo thiếu `.env` (lần đầu báo lỗi là bình thường). Trên VPS chạy:
   ```bash
   bash /srv/sotd/incoming/deploy/setup-env.sh   # hỏi tên miền, email, mật khẩu Quản trị/Hiệu trưởng/demo (nhập ẩn)
   ```
   Script sinh `OTP_SECRET`, `FILE_URL_SECRET`, mật khẩu Postgres; không ghi đè `.env` đã có (thêm `--force` để tạo lại).
4. Chạy lại `.\deploy\deploy.ps1` (build image, migrate, khởi động; Caddy tự xin chứng chỉ HTTPS khi DNS đã đúng).
5. Khóa Web Push: `docker compose -p sotd --env-file /srv/sotd/.env -f /srv/sotd/app/docker-compose.prod.yml run --rm api pnpm -s push:keys`, dán hai dòng `VAPID_*` vào `.env`, bỏ dấu `#` và đặt `VAPID_SUBJECT=mailto:<email>`; chạy lại `docker compose ... up -d api`.
6. Tạo tài khoản và dữ liệu mẫu (xem mục 3).
7. `bash /srv/sotd/app/deploy/install-cron.sh` (cron sao lưu 02:00 giờ VN).

Để gõ lệnh ngắn trên VPS, đặt alias (một lần):

```bash
alias sotd='docker compose -p sotd --env-file /srv/sotd/.env -f /srv/sotd/app/docker-compose.prod.yml'
```

## 3. Chạy CLI trong container

Image giữ đủ `node_modules` (gồm Prisma CLI và `tsx`) nên mọi lệnh package chạy trực tiếp:

| Việc                                 | Lệnh                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Áp migration                         | `sotd run --rm api pnpm -s db:deploy` (deploy.ps1 tự chạy)                                             |
| Tạo Quản trị/Hiệu trưởng từ `SEED_*` | `sotd run --rm api pnpm -s db:seed`                                                                    |
| Dữ liệu mẫu                          | `sotd run --rm api pnpm -s db:seed-demo` (cần `SEED_DEMO_PASSWORD` và `ALLOW_DEMO_IN_PRODUCTION=true`) |
| Sinh khóa VAPID                      | `sotd run --rm api pnpm -s push:keys`                                                                  |
| Dọn dữ liệu cũ thủ công              | `sotd run --rm api pnpm -s jobs:retention`                                                             |
| Đổi vai trò                          | `sotd run --rm api pnpm -s user:set-role <email> <ROLE>`                                               |

(Job dọn dữ liệu cũng tự chạy 00:30 hằng ngày trong API nên không cần cron riêng.)

## 4. Cập nhật phiên bản

Trên máy bạn: `.\deploy\deploy.ps1` (mặc định `HEAD`) hoặc `.\deploy\deploy.ps1 -Ref <nhánh|commit>`. Script: `git archive` (chỉ phần đã commit — có thay đổi chưa commit thì cảnh báo) → `scp` → trên VPS: sao lưu `*-pre` (không sao lưu được thì dừng, chưa đổi gì) → build → `prisma migrate deploy` → khởi động → chờ `/api/v1/health` tối đa 90 giây → kiểm tra Caddyfile hợp lệ và container web còn chạy. Lỗi thì dựng lại image cũ và in hướng dẫn khôi phục DB (migration đã chạy **không** tự hoàn tác).

Deploy chạy tách khỏi phiên ssh (`remote-run.sh`): rớt mạng giữa chừng thì VPS vẫn làm tiếp; xem lại bằng `tail -f /srv/sotd/incoming/sotd-<thời điểm>.log`. Deploy, sao lưu và khôi phục dùng chung khóa `/srv/sotd/.ops.lock` nên không chạy chồng nhau.

## 5. Sao lưu và khôi phục

- Tự động 02:00 hằng đêm (`backup.sh`): `sotd-db-<ts>.dump` (pg_dump `-Fc`) + `sotd-files-<ts>.tar.gz`, giữ 14 bản (14 ngày). Bản tự tạo trước mỗi deploy/khôi phục có đuôi `-pre`, giữ riêng 10 bản nên deploy nhiều lần không đẩy bản hằng đêm ra. Log: `/srv/sotd/backups/backup.log`.
- Khôi phục thật bị lỗi giữa chừng: script in đường dẫn bản `-pre` vừa tạo và lệnh để quay lại trạng thái trước khi khôi phục.
- Tải về máy mỗi tuần: `.\deploy\pull-backup.ps1` (lưu vào thư mục chỉ định bằng `-Dest`; nên để ngoài thư mục mã nguồn).
- Thử khôi phục không đụng dữ liệu thật: `bash /srv/sotd/app/deploy/restore.sh --test /srv/sotd/backups/sotd-db-<ts>.dump`.
- Khôi phục thật: `bash /srv/sotd/app/deploy/restore.sh <file.dump>` — phải gõ `KHOI PHUC`; script tự sao lưu trạng thái hiện tại trước, giữ thư mục files cũ dưới tên `files.before-restore-<ts>`.

## 6. Xóa dữ liệu demo để dùng thật

`bash /srv/sotd/app/deploy/reset-data.sh` — gõ `XOA SACH`; tự sao lưu, xóa DB + files, tạo lại cấu trúc, tạo lại Quản trị/Hiệu trưởng từ `SEED_*`, gỡ `ALLOW_DEMO_IN_PRODUCTION` khỏi `.env`.

## 7. Đổi cấu hình (SMTP, khóa…)

Sửa `/srv/sotd/.env` rồi `sotd up -d api` (compose tạo lại container với biến mới). Production **bắt buộc** `SMTP_HOST`: `setup-env.sh` đặt giá trị giữ chỗ `smtp.chua-cau-hinh.invalid` — API vẫn chạy nhưng không gửi được OTP đến khi điền `SMTP_HOST/PORT/USER/PASS` thật (hộp thư `thongbao@<tên miền>`, D-113); có thể dùng `bash /srv/sotd/app/deploy/set-smtp.sh` để nhập cấu hình bằng câu hỏi (mật khẩu nhập ẩn). Mật khẩu có ký tự đặc biệt cần đặt trong dấu nháy đơn `'...'`.

## 8. Xem log và trạng thái

```bash
sotd ps
sotd logs --tail 100 -f api
sotd logs --tail 100 web
tail -n 50 /srv/sotd/backups/backup.log
```
