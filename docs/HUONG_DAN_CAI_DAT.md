# Hướng dẫn cài đặt và chạy trên máy tính

Hướng dẫn này dành cho người lần đầu chạy dự án. Tất cả làm trên **Windows 10/11**, không cần Docker. Máy macOS/Linux xem [mục cuối](#chạy-trên-macos-hoặc-linux).

Thời gian làm lần đầu khoảng 20–30 phút, chủ yếu là chờ tải và cài phần mềm.

---

## Bước 1. Cài 3 phần mềm

| Phần mềm           | Tải ở đâu                                                               | Ghi chú khi cài                                                                                                                          |
| ------------------ | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Node.js 24 LTS** | https://nodejs.org → nút "LTS"                                          | Bấm Next đến hết, giữ mặc định.                                                                                                          |
| **Git**            | https://git-scm.com/download/win                                        | Giữ mặc định.                                                                                                                            |
| **PostgreSQL 17**  | https://www.postgresql.org/download/windows/ → "Download the installer" | Khi bộ cài hỏi mật khẩu cho tài khoản `postgres`, đặt một mật khẩu và **ghi lại**. Cổng giữ `5432`. Bỏ chọn "Stack Builder" ở bước cuối. |

Cài xong, **khởi động lại máy** (hoặc ít nhất đóng mọi cửa sổ PowerShell đang mở) để Windows nhận các lệnh mới.

## Bước 2. Mở PowerShell

Bấm nút **Start**, gõ `PowerShell`, chọn **Windows PowerShell**. Mọi lệnh bên dưới gõ (hoặc dán bằng chuột phải) vào cửa sổ này rồi bấm **Enter**.

Kiểm tra đã cài đủ:

```powershell
node -v
git --version
```

Thấy số phiên bản (ví dụ `v24.x.x`) là được. Nếu báo "not recognized", hãy khởi động lại máy rồi thử lại.

## Bước 3. Tải mã nguồn

Chọn một thư mục làm việc, ví dụ ổ `D:`:

```powershell
cd D:\
git clone https://github.com/letuanhaoc23dtntthanhpho-oss/so-thi-dua.git
cd so-thi-dua
```

Người tham gia phát triển dùng nhánh `dev`:

```powershell
git checkout dev
```

## Bước 4. Cài thư viện

```powershell
corepack enable
pnpm install
```

- `corepack enable` bật công cụ `pnpm` có sẵn trong Node.js. Nếu báo lỗi quyền, mở PowerShell bằng **Run as administrator** và chạy lại riêng lệnh này.
- `pnpm install` tải thư viện, mất vài phút lần đầu.

## Bước 5. Tạo cơ sở dữ liệu

Dán cả khối lệnh sau. Khi được hỏi `Password for user postgres`, nhập mật khẩu đã đặt ở Bước 1 (gõ không hiện chữ, cứ gõ rồi Enter):

```powershell
$psql = "C:\Program Files\PostgreSQL\17\bin\psql.exe"
& $psql -U postgres -h localhost -c "CREATE ROLE sotd LOGIN SUPERUSER PASSWORD 'sotd'"
$env:PGPASSWORD = 'sotd'
foreach ($db in 'sotd','sotd_test','sotd_e2e') { & $psql -U sotd -h localhost -d postgres -c "CREATE DATABASE $db" }
```

Thấy 3 dòng `CREATE DATABASE` là thành công. Ba cơ sở dữ liệu:

- `sotd`: dữ liệu khi chạy ứng dụng.
- `sotd_test`: dùng khi chạy kiểm thử (tên bắt buộc kết thúc `_test`).
- `sotd_e2e`: dùng cho kiểm thử đầu-cuối (tên bắt buộc kết thúc `_e2e`).

> Tài khoản `sotd`/`sotd` chỉ dùng trên máy cá nhân. Máy chủ thật phải dùng mật khẩu riêng, xem [`VPS_SETUP.md`](VPS_SETUP.md).

## Bước 6. Tạo file cấu hình `apps/api/.env`

```powershell
Copy-Item apps/api/.env.example apps/api/.env
notepad apps/api/.env
```

Notepad mở file cấu hình. Cần điền các dòng sau, phần còn lại giữ nguyên:

| Dòng                       | Điền gì                                                   |
| -------------------------- | --------------------------------------------------------- |
| `OTP_SECRET=`              | Một chuỗi ngẫu nhiên (cách tạo ở dưới)                    |
| `FILE_URL_SECRET=`         | Một chuỗi ngẫu nhiên khác                                 |
| `SEED_ADMIN_PASSWORD=`     | Mật khẩu tài khoản Quản trị (từ 6 ký tự)                  |
| `SEED_PRINCIPAL_PASSWORD=` | Mật khẩu tài khoản Hiệu trưởng (từ 6 ký tự)               |
| `SEED_DEMO_PASSWORD=`      | Mật khẩu chung cho các tài khoản dữ liệu mẫu (từ 6 ký tự) |

Tạo chuỗi ngẫu nhiên: chạy lệnh này 2 lần trong PowerShell, mỗi lần chép kết quả vào một dòng:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Lưu ý:

- **Mật khẩu không được chứa ký tự `#`.**
- Không gửi file `.env` cho người khác, không đưa lên GitHub (dự án đã chặn sẵn).

Lưu file (Ctrl+S) rồi đóng Notepad.

## Bước 7. Dựng bảng dữ liệu và tài khoản ban đầu

```powershell
pnpm --filter @sotd/api db:migrate
pnpm --filter @sotd/api db:seed
pnpm --filter @sotd/api db:seed-demo
```

- `db:migrate` tạo các bảng.
- `db:seed` tạo tài khoản Quản trị và Hiệu trưởng theo email/mật khẩu trong `.env`.
- `db:seed-demo` (không bắt buộc) tạo dữ liệu mẫu: lớp, giáo viên, học sinh, điểm, đơn ra ngoài… để dùng thử.

## Bước 8. Chạy ứng dụng

Cần **hai cửa sổ PowerShell** để mở song song. Trong mỗi cửa sổ, trước tiên `cd` vào thư mục dự án (ví dụ `cd D:\so-thi-dua`).

Cửa sổ 1, chạy máy chủ API:

```powershell
pnpm --filter @sotd/api dev
```

Cửa sổ 2, chạy giao diện web:

```powershell
pnpm --filter @sotd/web dev
```

Mở trình duyệt, vào **http://localhost:5173**. Giữ nguyên hai cửa sổ trong lúc dùng; muốn dừng thì bấm **Ctrl+C** ở mỗi cửa sổ.

Lần sau chỉ cần làm lại Bước 8.

### Tài khoản dùng thử (sau khi chạy `db:seed-demo`)

Mật khẩu của mọi tài khoản dưới đây là giá trị `SEED_DEMO_PASSWORD` đã đặt ở Bước 6.

| Vai trò                    | Email đăng nhập                                                                |
| -------------------------- | ------------------------------------------------------------------------------ |
| Quản trị                   | `quantri@demo.local`                                                           |
| Hiệu trưởng                | `hieutruong@demo.local`                                                        |
| Hiệu phó                   | `hieupho@demo.local`                                                           |
| Bảo vệ                     | `baove@demo.local`                                                             |
| Giáo viên chủ nhiệm        | `gv01@demo.local` … `gv07@demo.local` (`gv01` = lớp 6A1, `gv07` = lớp 12A1)    |
| Giáo viên phụ trách nề nếp | `gv08@demo.local`, `gv09@demo.local` (giáo viên bộ môn kiêm nề nếp, chấm điểm) |
| Giáo viên bộ môn           | `gv10@demo.local` (chỉ dạy)                                                    |
| Lớp trưởng lớp 10A1        | `hs.10a1.01@demo.local`                                                        |
| Cờ đỏ lớp 10A1             | `hs.10a1.02@demo.local`                                                        |
| Học sinh khác              | `hs.<lớp>.<số>@demo.local` (số từ 01 đến 10), ví dụ `hs.6a1.03@demo.local`     |

Dữ liệu mẫu gồm 7 lớp (6A1, 7A1, 8A1, 9A1, 10A1, 11A1, 12A1), 70 học sinh có hồ sơ đầy đủ (số CCCD là số giả), 10 giáo viên, thời khóa biểu đủ tuần cho mọi lớp, đơn ra ngoài ở nhiều trạng thái, thông báo và 3 tuần phiếu chấm trừ điểm. Chỉ **Cờ đỏ** và **Giáo viên phụ trách nề nếp** chấm điểm được.

> Giữ `SEED_DEMO_CLASSES=false` (mặc định) khi dùng `db:seed-demo`, nếu không `db:seed` sẽ tạo thêm các lớp rỗng bên cạnh 7 lớp mẫu.

### Mã xác nhận (OTP) khi đăng ký, quên mật khẩu

Trên máy cá nhân, hệ thống **không gửi email thật**: mã OTP được in ra ở **cửa sổ 1 (API)**. Muốn gửi email thật, đặt các biến `SMTP_*` trong `.env` (xem mục "Email gửi mã OTP" trong [`VPS_SETUP.md`](VPS_SETUP.md)).

### Mở trên điện thoại cùng mạng Wi-Fi

Ở cửa sổ 2, thay lệnh chạy web bằng:

```powershell
pnpm --filter @sotd/web exec vite --host
```

Rồi trên điện thoại vào `http://<địa chỉ IP máy tính>:5173`. Xem IP máy tính bằng lệnh `ipconfig` (dòng IPv4 Address). Nếu Windows hỏi tường lửa, chọn **Allow**.

---

## Cấu hình thêm (không bắt buộc)

### Nội dung chấm điểm

Chấm điểm theo kiểu trừ điểm, không dùng AI nên không cần khóa API nào. Nội dung chấm, đối tượng, tiêu chí và mức trừ do Quản trị hoặc Giáo viên phụ trách nề nếp cấu hình ở **Quản lý nề nếp › Nội dung chấm**; `db:seed-demo` đã nạp sẵn Nội vụ, Vệ sinh khu vực, Nền nếp, Lao động.

### Thông báo đẩy về điện thoại (Web Push)

```powershell
pnpm --filter @sotd/api push:keys
```

Chép 3 giá trị in ra vào `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:<email của bạn>` trong `.env`. Thông báo đẩy cần HTTPS nên chỉ thử đầy đủ được khi chạy trên máy chủ có tên miền.

### Dòng liên hệ ở trang Quyền riêng tư

`PRIVACY_CONTACT` là dòng liên hệ hiện ở trang `/quyen-rieng-tu`; bỏ trống thì hiện "Liên hệ quản trị viên nhà trường".

### Giới hạn theo địa chỉ mạng

Cả trường thường dùng chung một địa chỉ mạng (Wi-Fi), nên các giới hạn được đặt để không chặn nhầm cả trường; chỉ chỉnh khi gặp lỗi `429 rate_limited` hàng loạt:

- `LOGIN_IP_LIMIT_MAX`: số lần đăng nhập **sai** tối đa mỗi 15 phút từ một địa chỉ mạng (mặc định 300; đăng nhập đúng không tính).
- `OTP_DAILY_LIMIT`: số mã xác nhận (đăng ký + gửi lại) tối đa mỗi 24 giờ cho một email trên một địa chỉ mạng (mặc định 10).

---

## Kiểm thử

```powershell
pnpm lint          # kiểm tra quy tắc viết code
pnpm typecheck     # kiểm tra kiểu TypeScript
pnpm test          # kiểm thử tự động (shared, api, web)
```

Kiểm thử đầu-cuối bằng trình duyệt thật (Playwright). Cài trình duyệt một lần:

```powershell
pnpm --filter @sotd/e2e exec playwright install
pnpm e2e
```

Mỗi lần chạy, `pnpm e2e` tự tạo lại DB `sotd_e2e`, chạy API ở cổng 3100 và web ở cổng 4317, không ảnh hưởng dữ liệu đang dùng.

Chạy riêng một phần: `pnpm --filter @sotd/shared test`, `pnpm --filter @sotd/api test <đường dẫn file>`, `pnpm --filter @sotd/web test <đường dẫn file>`.

## Lệnh hữu ích khác

| Việc                                                         | Lệnh                                                                                                                                                     |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đổi vai trò một tài khoản                                    | `pnpm --filter @sotd/api user:set-role <email> <ROLE>` (ROLE: `STUDENT`, `TEACHER`, `HOMEROOM_TEACHER`, `GUARD`, `VICE_PRINCIPAL`, `PRINCIPAL`, `ADMIN`) |
| Dọn dữ liệu quá hạn lưu giữ (tự chạy hằng ngày khi API chạy) | `pnpm --filter @sotd/api jobs:retention`                                                                                                                 |
| Tạo lại mã Prisma sau khi đổi `schema.prisma`                | `pnpm --filter @sotd/api db:generate`                                                                                                                    |
| Kiểm tra kích thước gói web                                  | `pnpm --filter @sotd/web build; pnpm --filter @sotd/web bundle:check`                                                                                    |

## Sự cố thường gặp

| Hiện tượng                                             | Cách xử lý                                                                                                                                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node`, `pnpm`, `git` hoặc `psql` báo "not recognized" | Khởi động lại máy sau khi cài. Hoặc chạy: `$env:Path = [Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [Environment]::GetEnvironmentVariable("Path","User")` |
| Lệnh có `&&` báo lỗi                                   | Windows PowerShell 5.1 không hỗ trợ `&&`; chạy từng lệnh một                                                                                                                 |
| `corepack enable` báo lỗi quyền                        | Mở PowerShell bằng **Run as administrator**                                                                                                                                  |
| `password authentication failed` ở Bước 5              | Sai mật khẩu `postgres` đặt lúc cài PostgreSQL                                                                                                                               |
| Cổng 3000 hoặc 5173 đang bận                           | `Get-NetTCPConnection -LocalPort 3000` để xem tiến trình, rồi `Stop-Process -Id <PID>`                                                                                       |
| Lỗi import `src/generated`                             | `pnpm --filter @sotd/api db:generate`                                                                                                                                        |
| `demo_exists` khi chạy `db:seed-demo`                  | Dữ liệu mẫu đã có. Muốn tạo lại: xóa và tạo lại DB `sotd` bằng `psql`, rồi chạy lại Bước 7                                                                                   |
| `429 rate_limited` khi đăng nhập                       | Đăng nhập sai quá nhiều lần; đợi 15 phút hoặc khởi động lại API                                                                                                              |
| Không thấy mã OTP                                      | Xem ở cửa sổ API (cửa sổ 1)                                                                                                                                                  |
| Kiểm thử từ chối chạy vì tên DB                        | Cố ý: DB kiểm thử phải kết thúc `_test`, DB e2e phải kết thúc `_e2e`                                                                                                         |

## Chạy trên macOS hoặc Linux

Cài Node.js 24, Git, PostgreSQL 17 bằng trình quản lý gói của hệ điều hành (ví dụ `brew install node@24 git postgresql@17`). Các lệnh `pnpm` giống hệt. Bước 5 thay bằng:

```bash
psql -U postgres -h localhost -c "CREATE ROLE sotd LOGIN SUPERUSER PASSWORD 'sotd'"
for db in sotd sotd_test sotd_e2e; do PGPASSWORD=sotd psql -U sotd -h localhost -d postgres -c "CREATE DATABASE $db"; done
```

Bước 6 dùng `cp apps/api/.env.example apps/api/.env` và mở bằng trình soạn thảo bất kỳ.

### Dùng Docker (nếu máy có sẵn)

Thay cho việc cài PostgreSQL ở Bước 1 và Bước 5:

```powershell
docker compose up -d
```

Lệnh này chạy PostgreSQL 17 (cổng 5432, tài khoản `sotd`/`sotd`, tạo sẵn DB `sotd` và `sotd_test`) và Mailpit, hộp thư thử nghiệm xem ở http://localhost:8025 (đặt `SMTP_HOST=localhost`, `SMTP_PORT=1025` trong `.env` để nhận mã OTP ở đó).

---

Triển khai lên máy chủ thật (Docker, Caddy, sao lưu): xem [`DEPLOY.md`](DEPLOY.md).
