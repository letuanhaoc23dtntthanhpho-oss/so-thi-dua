# Sổ Thi Đua & Học Vụ

Ứng dụng web quản lý **thi đua nề nếp** và **học vụ** cho Trường PTDT Nội trú THCS và THPT thành phố Quảng Ninh. Dùng được trên máy tính, máy tính bảng và điện thoại.

## Tính năng

- **Tài khoản:** đăng ký bằng email có mã xác nhận (OTP), duyệt tài khoản, quên/đổi mật khẩu. Menu tài khoản ở góc phải: xem, sửa thông tin cá nhân, đổi mật khẩu, xóa tài khoản, đăng xuất.
- **Vai trò:** Học sinh, Lớp trưởng, Cờ đỏ, Giáo viên, Giáo viên chủ nhiệm, Giáo viên phụ trách nề nếp, Tổ trưởng, Bảo vệ, Phó hiệu trưởng, Hiệu trưởng, Quản trị viên.
- **Quản lý nề nếp:**
  - Chấm điểm phòng ở, khu vực, lớp học (chấm tay, chấm bằng AI từ ảnh, nhắc nhở) — chỉ Cờ đỏ và Giáo viên phụ trách nề nếp.
  - Xem lại: lớp gửi đề nghị xem lại điểm, Giáo viên phụ trách nề nếp xử lý.
  - Tổng kết điểm nề nếp: xếp hạng tuần, chi tiết điểm, xuất Excel.
  - Tiêu chí chấm điểm, Phòng và khu vực, Nhân sự chấm (Cờ đỏ, Giáo viên phụ trách nề nếp).
- **Học vụ:** đơn xin ra ngoài trường (học sinh gửi, GVCN duyệt, Bảo vệ xác nhận ra/về ở cổng), thời khóa biểu, thông báo của trường.
- **Quản lý:** duyệt tài khoản, tài khoản, Tổ, lớp, GVCN, Lớp trưởng.
- **Màn danh sách thống nhất:** tìm kiếm, thêm, sửa, xóa, phân trang, **xuất Excel** theo điều kiện tìm kiếm và **nhập Excel** hàng loạt (có file mẫu, xem trước lỗi từng dòng).
- **Thông báo đẩy** về điện thoại/máy tính (Web Push), cài như ứng dụng (PWA).
- Trang công khai **Quyền riêng tư** (`/quyen-rieng-tu`), tự dọn dữ liệu quá hạn lưu giữ.

## Công nghệ

| Phần          | Công nghệ                                                                           |
| ------------- | ----------------------------------------------------------------------------------- |
| Giao diện     | React 19, TypeScript, Vite, Ant Design 6, TanStack Query                            |
| Máy chủ       | Node.js, TypeScript, Fastify 5, Prisma 7, zod                                       |
| Cơ sở dữ liệu | PostgreSQL 17                                                                       |
| Lưu ảnh/tệp   | Thư mục riêng trên máy chủ, truy cập bằng đường dẫn có chữ ký (hết hạn sau 10 phút) |
| Kiểm thử      | Vitest, Playwright, axe (kiểm tra truy cập)                                         |

## Cấu trúc thư mục

```
apps/api         Máy chủ API (Fastify + Prisma)
apps/web         Giao diện web (React + Ant Design)
packages/shared  Quy tắc nghiệp vụ, kiểu dữ liệu và kiểm tra dữ liệu dùng chung
e2e              Kiểm thử đầu-cuối bằng trình duyệt (Playwright)
docs             Tài liệu
```

## Chạy thử nhanh

Cần cài sẵn **Node.js 24**, **Git**, **PostgreSQL 17**. Hướng dẫn từng bước cho người mới (cài phần mềm, tạo cơ sở dữ liệu, file cấu hình, tài khoản dùng thử): **[docs/HUONG_DAN_CAI_DAT.md](docs/HUONG_DAN_CAI_DAT.md)**.

Tóm tắt khi đã có cơ sở dữ liệu và file `apps/api/.env`:

```powershell
corepack enable
pnpm install
pnpm --filter @sotd/api db:migrate
pnpm --filter @sotd/api db:seed
pnpm --filter @sotd/api db:seed-demo     # dữ liệu mẫu, không bắt buộc

pnpm --filter @sotd/api dev              # cửa sổ 1: API ở http://localhost:3000
pnpm --filter @sotd/web dev              # cửa sổ 2: web ở http://localhost:5173
```

## Kiểm thử

```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm e2e        # cần cài trình duyệt: pnpm --filter @sotd/e2e exec playwright install
```

GitHub Actions tự chạy lint, typecheck và test cho mỗi lần đẩy code (`.github/workflows/ci.yml`).

## Tham gia phát triển

- `master`: bản ổn định, chỉ cập nhật qua Pull Request đã được duyệt.
- `dev`: nhánh phát triển. Tạo nhánh mới từ `dev` (ví dụ `feature/ten-tinh-nang`, `fix/ten-loi`), đẩy lên rồi mở Pull Request vào `dev`.
- Trước khi mở Pull Request: chạy `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- Không đưa file `.env`, mật khẩu hay khóa API lên repo.

## Tài liệu

| Tài liệu                                                 | Nội dung                                                                |
| -------------------------------------------------------- | ----------------------------------------------------------------------- |
| [docs/HUONG_DAN_CAI_DAT.md](docs/HUONG_DAN_CAI_DAT.md)   | Cài đặt và chạy trên máy tính                                           |
| [docs/THIET_KE.md](docs/THIET_KE.md)                     | Thiết kế hệ thống: kiến trúc, cơ sở dữ liệu, API, phân quyền, giao diện |
| [docs/DECISIONS.md](docs/DECISIONS.md)                   | Các quyết định thiết kế (mã `D-xx` được nhắc trong code)                |
| [docs/SECURITY_CHECKLIST.md](docs/SECURITY_CHECKLIST.md) | Danh mục kiểm tra bảo mật                                               |
| [docs/VPS_SETUP.md](docs/VPS_SETUP.md)                   | Triển khai lên máy chủ, tên miền, gửi email                             |
