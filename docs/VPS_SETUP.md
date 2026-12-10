# Chuẩn bị VPS, tên miền và email

Làm **một lần**, trước khi triển khai lên VPS (D-25, D-112). Các bước triển khai và cập nhật sau đó nằm ở [`DEPLOY.md`](DEPLOY.md).
Cấu hình VPS hiện có: 8 nhân · 16 GB RAM · 120 GB ổ — dư cho hệ thống này.

Ký hiệu: `IP_VPS` = địa chỉ IP của VPS, `tenmien.vn` = tên miền của bạn, `thidua.tenmien.vn` = địa chỉ web sẽ dùng (đổi tùy ý).

---

## 1. Hệ điều hành

- Khuyến nghị **Ubuntu Server 24.04 LTS** (hoặc 26.04 LTS). Tài liệu này viết cho Ubuntu.
- Nếu VPS đang chạy bản khác (ví dụ AlmaLinux/Rocky/CentOS 8), vào trang quản lý VPS của nhà cung cấp → **Cài lại hệ điều hành** → chọn Ubuntu LTS. VPS mới chưa có dữ liệu nên cài lại không mất gì.

## 2. Trỏ tên miền về VPS

Vào trang quản lý **DNS** của nơi bán tên miền, thêm bản ghi:

| Loại | Tên (Host) | Giá trị  | TTL |
| ---- | ---------- | -------- | --- |
| A    | `thidua`   | `IP_VPS` | 300 |

(Muốn dùng thẳng `tenmien.vn` thì Tên = `@`, thêm bản ghi `www` cùng giá trị để Caddy chuyển `www` về tên miền chính.) Chờ vài phút đến vài giờ, rồi kiểm tra trên máy tính:

```bash
nslookup thidua.tenmien.vn      # phải trả về IP_VPS
```

## 3. Đăng nhập an toàn bằng SSH key

Trên **máy tính của bạn** (Windows dùng PowerShell, macOS/Linux dùng Terminal):

```bash
ssh-keygen -t ed25519 -C "sotd"          # Enter để chấp nhận mặc định
ssh root@IP_VPS                          # mật khẩu root do nhà cung cấp gửi
```

Trên **VPS** (đang đăng nhập root):

```bash
adduser deploy                           # đặt mật khẩu mạnh, lưu lại
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh && chmod 700 /home/deploy/.ssh
nano /home/deploy/.ssh/authorized_keys   # dán nội dung file ~/.ssh/id_ed25519.pub trên máy bạn
chmod 600 /home/deploy/.ssh/authorized_keys && chown -R deploy:deploy /home/deploy/.ssh
```

Mở **cửa sổ terminal mới** trên máy bạn, thử `ssh deploy@IP_VPS` (không hỏi mật khẩu là đúng). **Chỉ khi vào được** mới khóa đăng nhập root và mật khẩu:

```bash
sudo tee /etc/ssh/sshd_config.d/00-hardening.conf >/dev/null <<'EOF'
PermitRootLogin no
PasswordAuthentication no
EOF
sudo systemctl restart ssh
```

(Đặt tên `00-…` để thắng các file cấu hình khác trong thư mục, ví dụ `50-cloud-init.conf`.)

## 4. Cập nhật, tường lửa, múi giờ

Đăng nhập bằng `ssh deploy@IP_VPS`:

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install ufw fail2ban unattended-upgrades git
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo dpkg-reconfigure -plow unattended-upgrades   # chọn Yes: tự cài bản vá bảo mật
sudo timedatectl set-timezone Asia/Ho_Chi_Minh
```

Lưu ý: cổng do Docker mở sẽ đi vòng qua `ufw`. Vì vậy trong `docker-compose.prod.yml` chỉ container Caddy được mở cổng 80/443; Postgres và API **không** mở cổng ra ngoài.

## 5. Cài Docker

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker deploy
exit                                     # thoát rồi ssh lại để nhận quyền nhóm docker
```

Kiểm tra sau khi ssh lại:

```bash
docker run --rm hello-world
docker compose version
```

## 6. Thư mục dữ liệu

```bash
sudo mkdir -p /srv/sotd/files /srv/sotd/backups
sudo chown -R deploy:deploy /srv/sotd
```

- `/srv/sotd/files` — kho file (ảnh chấm điểm, ảnh bằng chứng, tệp đính kèm thông báo) — D-23.
- `/srv/sotd/backups` — bản sao lưu hằng ngày (cron sao lưu do `deploy/install-cron.sh` cài khi triển khai).

## 7. Email gửi mã OTP — D-19, D-113

Hệ thống gửi mã OTP và thông báo qua SMTP. Cách nên dùng: **hộp thư theo tên miền** (ví dụ `thongbao@tenmien.vn`) do nhà cung cấp tên miền cấp, rồi thêm các bản ghi MX/SPF/DKIM/DMARC theo hướng dẫn của họ để thư không vào mục spam. Khi triển khai, `deploy/setup-env.sh` đặt giá trị giữ chỗ cho SMTP; điền giá trị thật bằng `deploy/set-smtp.sh` (mật khẩu nhập ẩn). Các biến cần có trong `.env` trên VPS:

```
SMTP_HOST=<máy chủ SMTP của hộp thư>
SMTP_PORT=465
SMTP_USER=thongbao@tenmien.vn
SMTP_PASS=<mật khẩu hộp thư>
MAIL_FROM="Tên trường <thongbao@tenmien.vn>"
```

Phương án dự phòng: một Gmail riêng cho hệ thống (không dùng Gmail cá nhân), bật **Xác minh 2 bước** rồi tạo **Mật khẩu ứng dụng** tại https://myaccount.google.com/apppasswords; dùng `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587` (hạn mức khoảng 500 thư/ngày).

## 8. Giữ bí mật

**Không** gửi mật khẩu, khóa hay file `.env` qua chat hoặc đưa lên git; chỉ đặt trong `/srv/sotd/.env` trên VPS (`chmod 600`).

## 9. Danh sách kiểm tra

- [ ] `nslookup thidua.tenmien.vn` trả về `IP_VPS`
- [ ] `ssh deploy@IP_VPS` vào được bằng key; `ssh root@IP_VPS` bị từ chối
- [ ] `sudo ufw status` chỉ mở OpenSSH, 80, 443
- [ ] `docker run --rm hello-world` chạy được không cần `sudo`
- [ ] `/srv/sotd/files` và `/srv/sotd/backups` tồn tại, thuộc `deploy`
- [ ] Có tài khoản SMTP của hộp thư gửi đi (giữ riêng)

Xong danh sách này là có thể bắt đầu triển khai theo [`DEPLOY.md`](DEPLOY.md) (`docker-compose.prod.yml`, Caddy, script deploy/backup).
