# Chuẩn bị VPS, tên miền, email và khóa AI

Làm **một lần**, trước khi triển khai bản thử lên VPS (D-25).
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

(Muốn dùng thẳng `tenmien.vn` thì Tên = `@`.) Chờ vài phút đến vài giờ, rồi kiểm tra trên máy tính:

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

- `/srv/sotd/files` — kho file (ảnh chấm điểm, ảnh bằng chứng) — D-23.
- `/srv/sotd/backups` — bản sao lưu hằng ngày (cài cron sao lưu khi triển khai).

## 7. Email gửi mã OTP (Gmail, miễn phí) — D-19

Nên tạo **một Gmail riêng cho hệ thống** (ví dụ `sothidua.<tentruong>@gmail.com`), không dùng Gmail cá nhân.

1. Đăng nhập Gmail đó → **Quản lý Tài khoản Google** → **Bảo mật** → bật **Xác minh 2 bước**.
2. Mở https://myaccount.google.com/apppasswords → tạo mật khẩu ứng dụng tên `So Thi Dua` → chép **16 ký tự**.
3. Giữ lại cho file `.env` khi triển khai:
   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=sothidua.<tentruong>@gmail.com
   SMTP_PASS=<16 ký tự, bỏ dấu cách>
   MAIL_FROM="Sổ Thi Đua <sothidua.<tentruong>@gmail.com>"
   ```

## 8. Khóa AI

- **Gemini (dùng trước — D-17):** vào https://aistudio.google.com → **Get API key** → tạo khóa → giữ cho `GEMINI_API_KEY`. Lưu ý điều khoản đã nêu ở D-17: chỉ nên thử với ảnh mẫu không có học sinh.
- **Claude (từ 15/12/2026):** Claude Console → **API Keys** → tạo khóa → giữ cho `ANTHROPIC_API_KEY`, rồi đổi `AI_PROVIDER=claude`.

**Không** gửi các khóa/mật khẩu này qua chat hay commit lên git; chỉ đặt trong file `.env` trên VPS.

## 9. Danh sách kiểm tra

- [ ] `nslookup thidua.tenmien.vn` trả về `IP_VPS`
- [ ] `ssh deploy@IP_VPS` vào được bằng key; `ssh root@IP_VPS` bị từ chối
- [ ] `sudo ufw status` chỉ mở OpenSSH, 80, 443
- [ ] `docker run --rm hello-world` chạy được không cần `sudo`
- [ ] `/srv/sotd/files` và `/srv/sotd/backups` tồn tại, thuộc `deploy`
- [ ] Có mật khẩu ứng dụng Gmail và khóa Gemini (giữ riêng)

Xong danh sách này là có thể bắt đầu triển khai (`docker-compose.prod.yml`, `Caddyfile`, script deploy/backup).
