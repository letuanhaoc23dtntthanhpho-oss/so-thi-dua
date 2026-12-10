# Sổ Thi Đua & Học Vụ

Ứng dụng web quản lý **thi đua nề nếp** và **học vụ** cho Trường PTDT Nội trú THCS và THPT thành phố Quảng Ninh. Dùng được trên máy tính, máy tính bảng và điện thoại.

## Tính năng

- **Tài khoản:** đăng ký bằng email có mã xác nhận (OTP), duyệt tài khoản, quên/đổi mật khẩu. Menu tài khoản ở góc phải: xem, sửa thông tin cá nhân, đổi mật khẩu, xóa tài khoản, đăng xuất. Trang đăng nhập có ảnh nền và logo trường.
- **Vai trò:** Học sinh, Lớp trưởng, Cờ đỏ, Giáo viên, Giáo viên chủ nhiệm (vai trò riêng), Giáo viên phụ trách nề nếp, Bảo vệ, Phó hiệu trưởng, Hiệu trưởng, Quản trị viên.
- **Quản lý nề nếp:**
  - **Nội dung chấm** do Quản lý tự cấu hình (ví dụ Nội vụ, Vệ sinh khu vực, Lao động, Nền nếp): đối tượng theo lớp hoặc danh sách riêng, tiêu chí và các mức trừ điểm.
  - Chấm điểm theo kiểu **trừ điểm** bằng phiếu chấm (kèm ảnh minh chứng, nhắc nhở) — chỉ Cờ đỏ và Giáo viên phụ trách nề nếp.
  - Xem lại: lớp gửi đề nghị xem lại điểm, Giáo viên phụ trách nề nếp xử lý.
  - Tổng kết điểm nề nếp: xếp hạng tuần (THCS và THPT riêng, lớp bị trừ ít nhất đứng đầu), chi tiết điểm, xuất Excel.
  - Nhân sự chấm (Cờ đỏ, Giáo viên phụ trách nề nếp).
- **Quản lý tài khoản và lớp học:** duyệt tài khoản, danh sách tài khoản (đổi vai trò, khóa, xóa mềm), lớp, GVCN, Lớp trưởng; **hồ sơ học sinh** (giới tính, ngày sinh, dân tộc, CCCD, số điện thoại) cho GVCN và Quản lý, nhập/xuất Excel theo lớp.
- **Học vụ:** đơn xin ra ngoài trường (học sinh gửi, GVCN duyệt, Bảo vệ xác nhận ra/về ở cổng), **thời khóa biểu**, thông báo của trường có **đính kèm tệp**.
- **Màn danh sách thống nhất:** tìm kiếm, thêm, sửa, xóa, phân trang, **xuất Excel** theo điều kiện tìm kiếm và **nhập Excel** hàng loạt (có file mẫu, xem trước lỗi từng dòng).
- **Thông báo đẩy** về điện thoại/máy tính (Web Push), cài như ứng dụng (PWA); hiệu ứng chuyển động nhẹ (tắt khi hệ thống bật giảm chuyển động).
- Trang công khai **Quyền riêng tư** (`/quyen-rieng-tu`), tự dọn dữ liệu quá hạn lưu giữ.

## Công nghệ

| Phần          | Công nghệ                                                                           |
| ------------- | ----------------------------------------------------------------------------------- |
| Giao diện     | React 19, TypeScript, Vite, Ant Design 6, TanStack Query, GSAP (hiệu ứng)           |
| Máy chủ       | Node.js, TypeScript, Fastify 5, Prisma 7, zod                                       |
| Cơ sở dữ liệu | PostgreSQL 17                                                                       |
| Lưu ảnh/tệp   | Thư mục riêng trên máy chủ, truy cập bằng đường dẫn có chữ ký (hết hạn sau 10 phút) |
| Triển khai    | Docker Compose, Caddy (HTTPS tự động), script triển khai và sao lưu                 |
| Kiểm thử      | Vitest, Playwright, axe (kiểm tra truy cập)                                         |

## Cấu trúc thư mục

```
apps/api         Máy chủ API (Fastify + Prisma)
apps/web         Giao diện web (React + Ant Design)
packages/shared  Quy tắc nghiệp vụ, kiểu dữ liệu và kiểm tra dữ liệu dùng chung
e2e              Kiểm thử đầu-cuối bằng trình duyệt (Playwright)
deploy           Script triển khai, sao lưu, khôi phục trên máy chủ
docker           Dockerfile và cấu hình Caddy, PostgreSQL cho bản triển khai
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
| [docs/VPS_SETUP.md](docs/VPS_SETUP.md)                   | Chuẩn bị máy chủ, tên miền, gửi email                                   |
| [docs/DEPLOY.md](docs/DEPLOY.md)                         | Triển khai bằng Docker + Caddy, cập nhật phiên bản, sao lưu             |
