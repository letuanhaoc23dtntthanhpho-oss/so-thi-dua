# Thiết kế hệ thống: Sổ Thi Đua & Học Vụ

> Đơn vị: Trường PTDT Nội trú THCS và THPT thành phố Quảng Ninh (hệ thống **đơn trường**).
> Tài liệu này mô tả thiết kế hệ thống: lược đồ CSDL, API, phân quyền, màn hình. Các diễn giải nghiệp vụ và lựa chọn kỹ thuật nằm ở [`docs/DECISIONS.md`](DECISIONS.md) (mã `D-xx`).
> **Phạm vi:** hệ thống không có Tài liệu, Bài tập, Giao việc, Đề AI; thay điểm danh theo tiết/buổi Tối bằng **Ra ngoài** (điểm danh ra khỏi trường) với vai trò **Bảo vệ**; **Thời khóa biểu** chỉ để xem; **Thông báo** có đính kèm tệp (D-35..D-46, D-101, D-109).
> **Chấm điểm:** theo **phiếu trừ điểm** với **Nội dung chấm tự cấu hình** (`ScoringCategory`, `ScoringTarget`, `Criterion`, `DeductionLevel`); không còn chấm bằng AI (D-93); xếp hạng tuần theo **tổng điểm trừ**, tách THCS/THPT/Khác (D-92..D-98).
> **Tổ chức:** không còn Tổ chuyên môn (D-99); có vai trò **Giáo viên chủ nhiệm** riêng (`HOMEROOM_TEACHER`, D-105), **hồ sơ học sinh** (`StudentProfile`, D-106) và **Quản lý tài khoản / Quản lý lớp học** (D-99, D-100). Triển khai thật bằng Docker Compose + Caddy: xem [`docs/DEPLOY.md`](DEPLOY.md) (D-112..D-115).

---

## 1. Kiến trúc tổng thể

```
┌──────────────────────┐   HTTPS (cookie phiên)   ┌───────────────────────────┐
│  apps/web            │ ───────────────────────▶ │  apps/api                 │
│  React 19 + Vite     │    /api/v1/* (JSON)      │  Fastify 5 + Prisma 7     │
│  antd 6, React Router│ ◀─────────────────────── │  zod (validate + types)   │
│  TanStack Query      │                          │  jobs: croner             │
│  Service Worker (Web │                          └──┬──────────┬──────────┬──┘
│  Push) + PWA manifest│                             │          │          │
└──────────────────────┘                    PostgreSQL 17   Kho file     SMTP, Web Push
          ▲                                          │      (thư mục
          │ Signed URL (GET /api/v1/files, 10 phút)  │      riêng tư)    (VAPID)
          └──────────────────────────────────────────┘
```

- **Monorepo pnpm** — 3 gói:
  - `apps/api` — Backend API (Fastify + Prisma). Là nơi **duy nhất** chạm DB, kho file, SMTP.
  - `apps/web` — Frontend SPA (React + antd). Chỉ gọi API; ảnh/tệp xem qua Signed URL do API cấp.
  - `packages/shared` — Code thuần TypeScript dùng chung: enum, schema zod (DTO), quy tắc nghiệp vụ thuần (làm tròn điểm, tuần theo giờ VN, quy tắc gửi duyệt lại, trạng thái đơn ra ngoài, tính quyền). **Không** phụ thuộc Node/DOM → test đơn vị nhanh.
- **Múi giờ nghiệp vụ:** `Asia/Ho_Chi_Minh` (UTC+7) cho mọi khái niệm "hôm nay", "tuần", "tháng" (kể cả "đơn ra ngoài hôm nay" ở màn cổng). DB lưu `timestamptz` (UTC).
- **Tuần:** Thứ 2 00:00 → Thứ 2 tuần sau 00:00 (giờ VN), khoảng nửa mở `[from, to)`.
- **Ngôn ngữ:** Giao diện tiếng Việt; mã nguồn, tên bảng, mã lỗi API bằng tiếng Anh.

### 1.1 Cấu trúc thư mục đích

```
.
├── apps/
│   ├── api/
│   │   ├── prisma/{schema.prisma, migrations/, seed.ts}
│   │   ├── prisma.config.ts
│   │   ├── src/
│   │   │   ├── app.ts              # buildApp(deps): FastifyInstance  (không listen)
│   │   │   ├── server.ts           # đọc env, buildApp, listen, đăng ký jobs
│   │   │   ├── config/env.ts       # zod parse process.env
│   │   │   ├── generated/prisma/   # output Prisma Client (gitignored)
│   │   │   ├── plugins/            # db.ts, auth.ts (session→request.user), errors.ts
│   │   │   ├── lib/                # password.ts, session-token.ts, mailer.ts, storage.ts,
│   │   │   │                       # ai-client.ts, push.ts, excel.ts, clock.ts, rate-limit.ts
│   │   │   ├── modules/<feature>/  # <feature>.routes.ts, <feature>.service.ts
│   │   │   ├── cli/                # set-role.ts, seed-demo.ts, seed-e2e.ts
│   │   │   └── jobs/               # retention.ts, leave-overdue.ts, appeal-overdue.ts, cleanup.ts
│   │   └── test/{helpers/, <feature>/*.test.ts}
│   └── web/
│       ├── public/{sw.js, manifest.webmanifest, icons/}
│       └── src/
│           ├── main.tsx, App.tsx, router.tsx
│           ├── api/                # client.ts (fetch wrapper), hooks theo feature
│           ├── auth/               # AuthProvider, guards
│           ├── layouts/AppLayout.tsx
│           ├── components/         # ResponsiveList, PhotoPicker, UndoBar...
│           ├── pages/<feature>/
│           └── lib/                # image.ts (nén), errors.ts (mã lỗi → tiếng Việt), push.ts
├── packages/shared/src/{enums.ts, schemas/, scoring.ts, time.ts, account.ts, permissions.ts, leave.ts, privacy.ts}
├── e2e/                          # @sotd/e2e — Playwright: playwright.config.ts, support/, specs/
├── docker-compose.yml            # postgres, mailpit (kho file là thư mục, không cần container)
├── docs/
└── .github/workflows/ci.yml
```

### 1.2 Thư viện chính (sàn phiên bản)

| Vai trò  | Thư viện                                                                                                                                                                           |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime  | Node.js ≥ 22 (khuyến nghị 24 LTS), pnpm ≥ 10, TypeScript ≥ 5.9, ESM                                                                                                                |
| API      | `fastify@5`, `fastify-type-provider-zod` (bản hỗ trợ zod 4), `zod@4`, `@fastify/cookie`, `@fastify/multipart`, `@fastify/helmet`                                                   |
| DB       | PostgreSQL 17, `prisma@7` + `@prisma/client@7` + `@prisma/adapter-pg` (Prisma 7 bắt buộc driver adapter và `prisma.config.ts`)                                                     |
| Mật khẩu | `@node-rs/argon2` (argon2id)                                                                                                                                                       |
| Lưu trữ  | Không cần thư viện/dịch vụ ngoài: `LocalDiskStorage` (Node `fs` + Signed URL HMAC) — D-23. Nếu sau này cần S3 thì thêm adapter `@aws-sdk/client-s3` cùng giao diện `ObjectStorage` |
| AI       | **Đã bỏ (D-93)** — không còn `AiClient`, `AI_PROVIDER`, khóa nhà cung cấp AI; mọi điểm do người chấm nhập                                                                          |
| Email    | `nodemailer` (SMTP)                                                                                                                                                                |
| Push     | `web-push` (VAPID)                                                                                                                                                                 |
| Excel    | `exceljs` (đọc + ghi phía server)                                                                                                                                                  |
| Jobs     | `croner`                                                                                                                                                                           |
| Web      | `react@19`, `react-dom@19`, `vite`, `antd@6`, `@ant-design/icons@6`, `react-router@7`, `@tanstack/react-query@5`, `dayjs`, `gsap` (tải chậm — D-98), `browser-image-compression`   |
| Test     | `vitest`, `@testing-library/react`, `msw@2`, `@playwright/test` (e2e, 3 viewport)                                                                                                  |

---

## 2. Vai trò, trạng thái & phân quyền

### 2.1 Mô hình vai trò

- `User.role`: `STUDENT | TEACHER | HOMEROOM_TEACHER | VICE_PRINCIPAL | PRINCIPAL | ADMIN | GUARD`.
  - Đăng ký chỉ chọn được `STUDENT` (mặc định) hoặc `TEACHER`.
  - **Giáo viên chủ nhiệm** (`HOMEROOM_TEACHER`, D-105): có mọi quyền của Giáo viên; **chỉ vai trò này** được chọn làm GVCN của lớp (`400 not_homeroom_teacher`). Đăng ký vẫn chọn "Giáo viên"; Admin-level đổi vai trò ở Quản lý tài khoản › Danh sách tài khoản. Đổi sang vai trò khác ⇒ tự rời các lớp đang chủ nhiệm.
  - **Bảo vệ** (`GUARD`, nhãn "Bảo vệ" — D-39): đăng ký như giáo viên → Admin duyệt → Admin đổi vai trò sang Bảo vệ ở Quản lý › Tài khoản (mọi Admin-level đều cấp/thu hồi được, quy tắc D-30 áp dụng). Bảo vệ chỉ dùng màn **Ra ngoài** (xác nhận ở cổng — §5.8) và **Tài khoản**; không chấm điểm, không Quản lý, không Lịch/Thông báo. Bảo vệ không phải giáo viên: không làm GVCN, không thuộc Tổ, không hiện trong danh sách GV.
  - `ADMIN`/`PRINCIPAL`/`VICE_PRINCIPAL` (gọi chung **Quản lý / Admin**, hàm `isAdminRole`; `ADMIN` là tài khoản quản trị tách riêng khỏi Hiệu trưởng — D-29) tạo bằng seed `SEED_ADMIN_*`/`SEED_PRINCIPAL_*` hoặc lệnh CLI `pnpm --filter @sotd/api user:set-role <email> <role>` (D-03).
  - **Khóa tài khoản (D-30):** `User.lockedAt != null` ⇒ `403 account_locked` ở đăng nhập (sau khi mật khẩu đúng; sai mật khẩu vẫn `401`) và mọi request có phiên; khóa ⇒ hủy mọi phiên. Thứ tự kiểm khi có phiên: `account_locked` trước `class_deleted`.
- **Vai trò suy ra** (không lưu cột riêng):
  - **Cờ đỏ** = `role = STUDENT` và `isRedFlag = true` (chấm điểm, xem báo cáo — **không** gửi/xử lý đề nghị xem lại, D-47/D-48).
  - **Giáo viên phụ trách nề nếp** (gọi tắt **GV nề nếp**, D-49) = `role = TEACHER` hoặc `HOMEROOM_TEACHER` và `isDisciplineTeacher = true` — cờ lưu trên tài khoản như Cờ đỏ; một hoặc nhiều người; Admin-level bật/tắt ở Quản lý › Nề nếp, chỉ cho GV `ACTIVE` chưa xóa (CHECK `user_discipline_teacher` — §3.1); cờ mất khi đổi vai trò khỏi GV hoặc xóa tài khoản (`releaseRoles`), khôi phục không trả lại. GV nề nếp **xử lý đề nghị xem lại toàn trường** và nhận thông báo đề nghị mới/quá hạn (D-48, D-50, D-56).
  - **GVCN** = tài khoản vai trò `HOMEROOM_TEACHER` được gán `Class.homeroomTeacherId = user.id` (có thể chủ nhiệm ≥ 1 lớp). Xem Kết quả, duyệt HS và đơn ra ngoài của lớp, xem/sửa **hồ sơ học sinh** lớp mình (D-106) và **gửi/rút đề nghị xem lại** cho dòng điểm của lớp CN (D-47).
  - **Lớp trưởng** = học sinh có `Class.monitorId = user.id` (mỗi lớp 1 lớp trưởng, do GVCN lớp đó hoặc Admin chỉ định — D-28). Kế thừa quyền HS (và Cờ đỏ nếu có) + **tạo đơn ra ngoài thay cho bạn cùng lớp** và xem các đơn mình đã tạo (D-46) + **gửi/rút đề nghị xem lại** cho dòng điểm của lớp mình (D-47).
- **Truy cập màn nghiệp vụ** chỉ khi: `emailVerifiedAt != null` **và** `status = ACTIVE` **và** `deletedAt = null`. Kiểm tra **mỗi request** từ DB (không cache trong token) → đổi trạng thái/xóa mềm có hiệu lực ngay.

### 2.2 Trạng thái tài khoản

```
register ──▶ UNVERIFIED ──(nhập đúng OTP)──▶ PENDING ──duyệt──▶ ACTIVE
                                               │  ▲
                                         từ chối│  │Gửi duyệt lại (theo quy tắc)
                                               ▼  │
                                             REJECTED (rejectCount++, lastRejectedAt=now)
Bất kỳ trạng thái + deletedAt != null  ⇒ "Đã xóa" (màn Chờ duyệt, chỉ đăng xuất/sửa tên)
UNVERIFIED quá 24 giờ ⇒ job dọn xóa hẳn (D-117); UNVERIFIED tạo quá 15 phút bị đăng ký đè khi người khác đăng ký cùng email/CCCD
```

**Quy tắc Gửi duyệt lại** (hàm thuần `canResubmit` trong `packages/shared/src/account.ts`):

- `rejectCount < 3` → được gửi ngay.
- `rejectCount ≥ 3` → chỉ được gửi khi `now − lastRejectedAt ≥ 10 phút`; trả kèm `retryAt` để UI đếm ngược. Quản lý/GVCN vẫn duyệt trực tiếp được tài khoản `REJECTED` bất kỳ lúc nào.
- `rejectCount` không tự reset (D-04).

### 2.3 Ma trận quyền (capabilities)

Cột **Admin** áp dụng cho cả ba vai trò `ADMIN`, `PRINCIPAL`, `VICE_PRINCIPAL` — **trừ** `handleAppeals` chỉ dành cho `ADMIN` (Hiệu trưởng/Phó HT chỉ xem hàng đợi Xem lại — D-48). Các cột "Cờ đỏ", "Lớp trưởng" kế thừa cột HS; "GVCN", "GV nề nếp" kế thừa cột GV (một người có thể vừa là GVCN vừa là GV nề nếp).

`computeCapabilities(input)` (shared) nhận `{ role, isRedFlag, isDisciplineTeacher, homeroomClassIds, monitorClassId }` và trả object dưới. API trả object này trong `GET /auth/me`; web dùng để dựng menu; **API luôn tự kiểm tra lại** (không tin client).

| Capability                                                                                                                                                        | HS           | Cờ đỏ        | Lớp trưởng     | GV          | GVCN              | GV nề nếp   | Admin                  | Bảo vệ      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------ | -------------- | ----------- | ----------------- | ----------- | ---------------------- | ----------- |
| `viewOwnClassResults` (Kết quả — xem điểm của lớp)                                                                                                                | ✓            | ✓            | ✓              |             | lớp CN            |             |                        |             |
| `submitAppeals` (gửi/rút đề nghị xem lại — D-47)                                                                                                                  |              |              | lớp mình       |             | lớp CN            |             |                        |             |
| `score` (Chấm điểm — D-78: chỉ Cờ đỏ và GV nề nếp)                                                                                                                |              | ✓            |                |             |                   | ✓           |                        |             |
| `viewAppeals` (màn Xem lại — D-48, D-78)                                                                                                                          |              | ✓ (chỉ xem)  |                |             |                   | toàn trường |                        |             |
| `handleAppeals` (chấp nhận/từ chối đề nghị — D-78)                                                                                                                |              |              |                |             |                   | toàn trường |                        |             |
| `viewDisciplineSummary` (Tổng kết điểm nề nếp — D-80: Xếp hạng tuần toàn trường + Chi tiết điểm theo phạm vi lớp; sửa/xóa dòng điểm: GV nề nếp và `ADMIN` — D-83) | ✓ (lớp mình) | ✓ (mọi lớp)  | ✓ (lớp mình)   | ✓ (mọi lớp) | lớp CN            | ✓ (mọi lớp) | ✓ (mọi lớp)            |             |
| `approveUsers`                                                                                                                                                    |              |              |                |             | HS lớp CN         |             | toàn trường            |             |
| `manageCriteria` / `manageRedFlags` (Tiêu chí; tab Cờ đỏ — D-81, D-82)                                                                                            |              |              |                |             |                   | ✓           | ✓                      |             |
| `manageDisciplineTeachers` (tab GV phụ trách nề nếp)                                                                                                              |              |              |                |             |                   |             | ✓                      |             |
| `manageOrg` (Danh sách, Lớp, Tài khoản)                                                                                                                           |              |              |                |             |                   |             | ✓                      |             |
| `manageAcademics` (Thông báo — tạo/sửa; cả trường chỉ Admin, D-64)                                                                                                |              |              |                | ✓           | ✓                 | ✓           | ✓                      |             |
| `viewStudentProfiles` (xem/sửa hồ sơ học sinh, Nhập/Xuất Excel hồ sơ — D-106)                                                                                     |              |              |                |             | lớp CN            |             | ✓                      |             |
| `viewAcademics` (Lịch, Thông báo — xem)                                                                                                                           | ✓            | ✓            | ✓              | ✓           | ✓                 | ✓           | ✓                      |             |
| Sửa Lịch (`isAdmin`)                                                                                                                                              |              |              |                |             |                   |             | ✓                      |             |
| `viewLeave` (tab **Quản lý học sinh ra/vào trường**, D-120)                                                                                                       | đơn của mình | đơn của mình | + đơn mình tạo |             | lớp CN            |             | toàn trường            | màn cổng    |
| `requestLeave` (tự tạo đơn ra ngoài cho mình)                                                                                                                     | ✓            | ✓            | ✓              |             |                   |             |                        |             |
| `requestLeaveForClassmates` (tạo đơn thay bạn cùng lớp)                                                                                                           |              |              | lớp mình       |             |                   |             |                        |             |
| `approveLeave` (duyệt/từ chối/thu hồi, tạo đơn cho HS — tự duyệt, "Đã biết" bản ghi không có đơn)                                                                 |              |              |                |             | lớp CN            |             | toàn trường            |             |
| `confirmGate` (Đã ra / Đã về, ghi nhận ra ngoài không có đơn)                                                                                                     |              |              |                |             | lớp CN (dự phòng) |             | toàn trường (dự phòng) | toàn trường |

Quy tắc quyền nề nếp (`permissions.ts`: D-78..D-83): `redFlag = isStudent && isRedFlag`; `discipline = isTeacher && isDisciplineTeacher`; `score = redFlag || discipline`; `viewAppeals = redFlag || discipline`; `handleAppeals = discipline`; `submitAppeals = (isStudent && monitorClassId !== null) || isHomeroom` (gửi từ Tổng kết → Chi tiết điểm, nút **Đề nghị xem lại** — D-79); `manageCriteria = manageRedFlags = isAdmin || discipline`; `manageDisciplineTeachers = isAdmin`; `viewDisciplineSummary = !isGuard`. Cờ `isDisciplineTeacher` trên vai trò khác `TEACHER` không có tác dụng. Phạm vi lớp (lớp mình, lớp CN) do API kiểm (§5.5, `summaryScopeOf`).

Quy tắc tính Ra ngoài (`permissions.ts`): `isGuard = role === GUARD`; `viewAcademics = !isGuard`; `viewLeave = isStudent || isHomeroom || isAdmin || isGuard`; `requestLeave = isStudent`; `requestLeaveForClassmates = isStudent && monitorClassId !== null`; `approveLeave = isHomeroom || isAdmin`; `confirmGate = isGuard || isHomeroom || isAdmin`. Bảo vệ mọi capability khác `false`. Phạm vi (lớp CN, lớp mình) do API kiểm (§5.8).

Đã bỏ (D-35, D-36): `takeAttendance`, `takeEveningAttendance`, `viewOwnAttendance`, `handleAttendanceRequests`, `createQuiz`, `receiveTasks`, `assignTasks`.

### 2.4 Điều hướng theo vai trò

Menu có **nhóm sổ xuống** (D-77, D-86). Nhóm **Quản lý nề nếp** (`/ne-nep`) gồm các chức năng con dưới đây; đường cũ `/cham-diem`, `/xem-lai`, `/ket-qua`, `/bao-cao`, `/quan-ly/tieu-chi|co-do|ne-nep` chuyển hướng sang đường mới (giữ query). Máy tính/máy tính bảng: menu trái sổ xuống + breadcrumb `Trang chủ > Quản lý nề nếp > …`; điện thoại: thanh dưới có nút nhóm "Nề nếp" mở danh sách con. Trang mặc định sau đăng nhập là chức năng con đầu tiên của menu.

| Mục menu                                         | Route                                                                                                                                                                                               | Hiện cho                                                                                                                                                                                    |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Quản lý nề nếp** › Chấm điểm                   | `/ne-nep/cham-diem` (tab Lịch sử: `/ne-nep/cham-diem/lich-su`)                                                                                                                                      | `score` (Cờ đỏ, GV nề nếp)                                                                                                                                                                  |
| **Quản lý nề nếp** › Xem lại                     | `/ne-nep/xem-lai` (`?id=`)                                                                                                                                                                          | `viewAppeals` — GV nề nếp xử lý; Cờ đỏ chỉ xem                                                                                                                                              |
| **Quản lý nề nếp** › Tổng kết điểm nề nếp        | `/ne-nep/tong-ket/xep-hang`, `/ne-nep/tong-ket/chi-tiet`                                                                                                                                            | `viewDisciplineSummary` (mọi vai trừ Bảo vệ); thay Kết quả + Báo cáo                                                                                                                        |
| **Quản lý nề nếp** › Nội dung chấm               | `/ne-nep/noi-dung` (chi tiết `/ne-nep/noi-dung/:id`: tab Đối tượng, Tiêu chí; đường cũ `/ne-nep/tieu-chi`, `/ne-nep/phong-khu-vuc` chuyển về đây)                                                   | `manageCriteria`                                                                                                                                                                            |
| **Quản lý nề nếp** › Quản lý nhân sự chấm nề nếp | `/ne-nep/nhan-su/co-do`, `/ne-nep/nhan-su/gv-ne-nep`                                                                                                                                                | `manageRedFlags` (tab GV nề nếp chỉ `manageDisciplineTeachers`)                                                                                                                             |
| Quản lý tài khoản                                | `/quan-ly` (tab **Duyệt tài khoản** `?tab=duyet`, **Danh sách tài khoản** `/quan-ly/tai-khoan` — D-99). Nội dung chấm, Cờ đỏ, GV nề nếp thuộc nhóm Quản lý nề nếp                                   | Admin đủ tab (tab Danh sách tài khoản chỉ `manageOrg`, D-30); GVCN tab Duyệt tài khoản (HS lớp CN; không còn Đổi lớp — D-88). Hiện khi `approveUsers \|\| manageOrg`                        |
| Quản lý lớp học                                  | `/lop` (bấm HS trong lớp ⇒ hồ sơ học sinh — D-106)                                                                                                                                                  | `manageOrg` (hồ sơ: `viewStudentProfiles`)                                                                                                                                                  |
| Học vụ                                           | `/hoc-vu/:tab` — `thoi-khoa-bieu` (Thời khóa biểu; `lich` cũ chuyển hướng — D-101), `ra-vao-truong` (Quản lý học sinh ra/vào trường; link cũ `ra-ngoai` tự chuyển — D-120), `thong-bao` (Thông báo) | `viewAcademics \|\| viewLeave`; tab hiển thị theo capability. Với **Bảo vệ** mục này có nhãn **"Quản lý học sinh ra/vào trường"** và trỏ thẳng `/hoc-vu/ra-vao-truong` (không có thanh tab) |
| Tài khoản (menu góc phải, D-91)                  | `/tai-khoan/thong-tin`, `/tai-khoan/chinh-sua`, `/tai-khoan/doi-mat-khau` (`/tai-khoan` chuyển sang `thong-tin`)                                                                                    | tất cả                                                                                                                                                                                      |

Tab Học vụ (D-35, D-36):

- **HS / Cờ đỏ:** Lịch (lớp mình), Ra ngoài (đơn của tôi + nút "Xin ra ngoài"), Thông báo.
- **Lớp trưởng:** như HS; tab Ra ngoài có thêm chọn "Cho bạn" khi tạo đơn và bộ lọc "Đơn tôi tạo" (D-46).
- **GV thường (không chủ nhiệm):** Lịch, Thông báo.
- **GVCN:** Lịch, Ra ngoài (đơn của lớp CN: Chờ duyệt, Đang ở ngoài, Cổng, Lịch sử), Thông báo.
- **Admin:** Lịch, Ra ngoài (toàn trường, lọc theo lớp), Thông báo.
- **Bảo vệ:** menu chỉ gồm **Ra ngoài** + **Tài khoản**; `/` chuyển thẳng tới `/hoc-vu/ra-ngoai` (mục đầu tiên của menu); vào `/hoc-vu/lich` hay `/hoc-vu/thong-bao` ⇒ chuyển về `/hoc-vu/ra-ngoai`.

---

## 3. Lược đồ CSDL (Prisma 7 — schema đích)

> Mỗi pha chỉ thêm các model nó cần bằng một migration riêng; dưới đây là **trạng thái cuối**. Ràng buộc mà Prisma không biểu diễn được ghi ở §3.1 và được thêm bằng SQL trong migration (`--create-only` rồi sửa file).

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"   // URL nằm trong prisma.config.ts (Prisma 7)
}

enum Role             { STUDENT TEACHER HOMEROOM_TEACHER VICE_PRINCIPAL PRINCIPAL ADMIN GUARD }   // GUARD = Bảo vệ (D-39); HOMEROOM_TEACHER = GVCN (D-105)
enum Gender           { MALE FEMALE }
enum UserStatus       { UNVERIFIED PENDING ACTIVE REJECTED }
enum TargetKind        { CLASS CUSTOM }                  // Nội dung chấm theo lớp / theo danh sách riêng (D-92)
enum EvaluationSource { MANUAL SKIP REMINDER }          // đã bỏ AI (D-93)
enum AppealStatus     { OPEN ACCEPTED REJECTED }
enum AppealSubmitterKind { HOMEROOM MONITOR }        // người gửi đề nghị: GVCN / Lớp trưởng (D-47)
enum RequestStatus    { PENDING APPROVED REJECTED }
enum DaySession       { MORNING AFTERNOON }            // chỉ dùng cho ô Lịch (đã bỏ EVENING — D-36)
enum Priority         { LOW NORMAL HIGH URGENT }
enum OtpPurpose        { VERIFY_EMAIL RESET_PASSWORD }   // mã OTP theo mục đích (D-69)
enum LeaveStatus      { PENDING APPROVED REJECTED CANCELLED }   // đơn ra ngoài (D-36..D-38)
// Đã bỏ (D-35, D-36): AttendanceStatus, AttendanceRequestKind, DocumentType, TaskStatus, QuizStatus

model User {
  id              String     @id @default(uuid()) @db.Uuid
  email           String     @unique                 // luôn lưu lowercase + trim
  passwordHash    String
  fullName        String
  role            Role       @default(STUDENT)
  status          UserStatus @default(UNVERIFIED)
  isRedFlag       Boolean    @default(false)
  isDisciplineTeacher Boolean @default(false)        // Giáo viên phụ trách nề nếp — chỉ TEACHER (CHECK user_discipline_teacher, D-49)
  classId         String?    @db.Uuid
  class           Class?     @relation("ClassStudents", fields: [classId], references: [id], onDelete: SetNull)
  rejectCount     Int        @default(0)
  lastRejectedAt  DateTime?
  emailVerifiedAt DateTime?
  privacyAcceptedAt DateTime?                  // thời điểm đồng ý Chính sách quyền riêng tư khi đăng ký (D-73); tài khoản cũ để null
  lockedAt        DateTime?                      // != null ⇒ bị khóa (D-30): 403 account_locked, hủy mọi phiên
  deletedAt       DateTime?
  createdAt       DateTime   @default(now())
  updatedAt       DateTime   @updatedAt

  sessions          AuthSession[]
  otps              EmailOtp[]
  homeroomClasses   Class[]        @relation("ClassHomeroom")
  monitorOf         Class?         @relation("ClassMonitor")
  evaluations       Evaluation[]   @relation("EvaluationScorer")
  submittedAppeals  Appeal[]       @relation("AppealSubmitter")
  resolvedAppeals   Appeal[]       @relation("AppealResolver")
  pushSubscriptions PushSubscription[]
  leaveRequests     LeaveRequest[] @relation("LeaveStudent")
  announcementReads AnnouncementRead[]
  profile           StudentProfile?                      // hồ sơ học sinh (D-106)

  @@index([status])
  @@index([classId])
}

model EmailOtp {
  id         String    @id @default(uuid()) @db.Uuid
  userId     String    @db.Uuid
  user       User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  codeHash   String                       // HMAC-SHA256(OTP_SECRET, code)
  expiresAt  DateTime                     // createdAt + 10 phút
  purpose    OtpPurpose @default(VERIFY_EMAIL) // mã của mục đích này không dùng được cho mục đích kia (D-69)
  attempts   Int       @default(0)        // tối đa 5
  consumedAt DateTime?
  createdAt  DateTime  @default(now())
  @@index([userId, createdAt])
  @@index([userId, purpose, createdAt])
  @@index([expiresAt])
}

model AuthSession {
  id         String   @id @default(uuid()) @db.Uuid
  userId     String   @db.Uuid
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  tokenHash  String   @unique            // sha256(token); token gốc chỉ nằm trong cookie
  expiresAt  DateTime                    // createdAt + 30 ngày
  createdAt  DateTime @default(now())
  lastUsedAt DateTime @default(now())
  @@index([userId])
  @@index([expiresAt])
}

model StudentProfile {                   // hồ sơ học sinh (D-106) — dữ liệu nhạy cảm
  userId      String   @id @db.Uuid
  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  gender      Gender
  dateOfBirth DateTime @db.Date
  ethnicity   String                       // 1 trong 54 dân tộc
  nationalId  String   @unique             // CCCD/mã định danh, 12 chữ số
  phone       String?                      // SĐT học sinh (tùy chọn)
  parentPhone String                       // SĐT phụ huynh
  updatedAt   DateTime @updatedAt
}

model Class {
  id                String   @id @default(uuid()) @db.Uuid
  name              String                     // duy nhất trong các lớp CHƯA xóa (index SQL §3.1)
  deletedAt         DateTime?                  // xóa mềm (D-06) — mở lại được
  deletedById       String?  @db.Uuid
  homeroomTeacherId String?  @db.Uuid
  homeroomTeacher   User?    @relation("ClassHomeroom", fields: [homeroomTeacherId], references: [id], onDelete: SetNull)
  monitorId         String?  @unique @db.Uuid   // Lớp trưởng (D-28) — HS ACTIVE thuộc lớp này
  monitor           User?    @relation("ClassMonitor", fields: [monitorId], references: [id], onDelete: SetNull)
  students          User[]   @relation("ClassStudents")
  evaluations       Evaluation[]
  appeals           Appeal[]                     // đề nghị xem lại gửi cho dòng của lớp (Appeal.classId)
  timetableSlots    TimetableSlot[]
  leaveRequests     LeaveRequest[]
  announcements     Announcement[]
  createdAt         DateTime @default(now())
}

model ScoringCategory {                   // "Nội dung chấm" (D-92)
  id         String     @id @default(uuid()) @db.Uuid
  name       String                                // duy nhất (không phân biệt hoa thường) trong các bản chưa xóa
  targetKind TargetKind                            // CLASS: đối tượng là lớp; CUSTOM: danh sách riêng (phòng, khu vực, vườn rau...)
  sortOrder  Int        @default(0)
  deletedAt  DateTime?                             // có phiếu ⇒ xóa mềm
  createdAt  DateTime   @default(now())
  targets     ScoringTarget[]
  criteria    Criterion[]
  evaluations Evaluation[]
}

model ScoringTarget {                            // đối tượng của nội dung CUSTOM
  id             String   @id @default(uuid()) @db.Uuid
  categoryId     String   @db.Uuid
  category       ScoringCategory @relation(fields: [categoryId], references: [id], onDelete: Cascade)
  name           String                            // duy nhất trong nội dung (bản chưa xóa)
  classId        String?  @db.Uuid                 // lớp phụ trách (D-63)
  class          Class?   @relation(fields: [classId], references: [id], onDelete: SetNull)
  scoringEnabled Boolean  @default(true)           // cờ "tắt chấm"
  deletedAt      DateTime?
  createdAt      DateTime @default(now())
  evaluations    Evaluation[]
}

model Criterion {
  id          String   @id @default(uuid()) @db.Uuid
  categoryId  String   @db.Uuid
  category    ScoringCategory @relation(fields: [categoryId], references: [id], onDelete: Cascade)
  name        String
  maxScore    Decimal  @db.Decimal(5, 2)           // > 0, ≤ 100, bội số 0,25
  sortOrder   Int      @default(0)
  deletedAt   DateTime?
  levels      DeductionLevel[]
  evaluations Evaluation[]
  createdAt   DateTime @default(now())
}

model DeductionLevel {                           // mức trừ của tiêu chí (D-94)
  id          String   @id @default(uuid()) @db.Uuid
  criterionId String   @db.Uuid
  criterion   Criterion @relation(fields: [criterionId], references: [id], onDelete: Cascade)
  code        String?                              // "V1", "V2"...
  description String                               // nội dung vi phạm, ≤ 500 ký tự
  points      Decimal  @db.Decimal(5, 2)           // điểm trừ mỗi đơn vị: > 0, ≤ 100, bội số 0,25
  unit        String?                              // "lỗi", "HS", "giường"...; null ⇒ trừ một lần
  sortOrder   Int      @default(0)
}

model ScoringBatch {                         // 1 lần bấm Lưu = 1 batch; id do client sinh (idempotency)
  id          String       @id @db.Uuid
  scorerId    String?      @db.Uuid
  createdAt   DateTime     @default(now())
  evaluations Evaluation[]
  @@index([createdAt])
}

model Evaluation {                           // 1 dòng = 1 tiêu chí (hoặc 1 Nhắc nhở) của 1 đối tượng
  id            String           @id @default(uuid()) @db.Uuid
  batchId       String           @db.Uuid
  batch         ScoringBatch     @relation(fields: [batchId], references: [id], onDelete: Cascade)
  categoryId    String           @db.Uuid
  category      ScoringCategory  @relation(fields: [categoryId], references: [id], onDelete: Cascade)
  categoryName  String                       // bản chụp
  source        EvaluationSource
  criterionId   String?          @db.Uuid
  criterion     Criterion?       @relation(fields: [criterionId], references: [id], onDelete: SetNull)
  criterionName String                       // bản chụp ("Nhắc nhở" với REMINDER)
  maxScore      Decimal          @db.Decimal(5, 2)   // bản chụp (0 với REMINDER)
  classId       String?          @db.Uuid            // nội dung CLASS ⇒ lớp đối tượng; CUSTOM ⇒ null (lớp tính theo ScoringTarget.classId lúc xem, D-63)
  class         Class?           @relation(fields: [classId], references: [id], onDelete: Cascade)
  targetId      String?          @db.Uuid            // nội dung CUSTOM
  target        ScoringTarget?   @relation(fields: [targetId], references: [id], onDelete: Cascade)
  targetName    String                       // bản chụp (CLASS ⇒ tên lớp)
  score         Decimal          @db.Decimal(5, 2)   // = max(0, maxScore − trừ), tính ở server
  deduction     Decimal          @db.Decimal(5, 2)   // phần thực trừ = maxScore − score (dùng cho xếp hạng)
  details       Json                         // EvaluationDetails: bản chụp mức trừ × số lượng + dòng phát sinh (D-94, D-95)
  note          String?
  photoKeys     String[]         @default([])
  scorerId      String?          @db.Uuid
  scorer        User?            @relation("EvaluationScorer", fields: [scorerId], references: [id], onDelete: SetNull)
  scorerName    String                       // bản chụp
  appeals       Appeal[]
  createdAt     DateTime         @default(now())
  updatedAt     DateTime         @updatedAt
  @@index([createdAt])
  @@index([classId, createdAt])
  @@index([targetId, createdAt])
  @@index([categoryId, createdAt])
  @@index([scorerId, createdAt])
  @@index([batchId])
  @@index([photoKeys], type: Gin)          // tìm ảnh còn được tham chiếu khi dọn ảnh
}

model Appeal {                               // "Đề nghị xem lại" (D-47..D-56)
  id                String              @id @default(uuid()) @db.Uuid
  evaluationId      String              @db.Uuid
  evaluation        Evaluation          @relation(fields: [evaluationId], references: [id], onDelete: Cascade)
  classId           String?             @db.Uuid   // bản chụp lớp sở hữu dòng lúc gửi — người nhận kết quả, quyền rút
  class             Class?              @relation(fields: [classId], references: [id], onDelete: SetNull)
  submittedById     String?             @db.Uuid
  submittedBy       User?               @relation("AppealSubmitter", fields: [submittedById], references: [id], onDelete: SetNull)
  submittedByName   String                         // bản chụp
  submitterKind     AppealSubmitterKind            // GVCN hay Lớp trưởng (bản chụp)
  reason            String
  evidenceKey       String?
  status            AppealStatus        @default(OPEN)
  originalScore     Decimal             @db.Decimal(4, 1)  // điểm tại lúc gửi
  newScore          Decimal?            @db.Decimal(4, 1)
  resolutionNote    String?
  resolvedById      String?             @db.Uuid
  resolvedBy        User?               @relation("AppealResolver", fields: [resolvedById], references: [id], onDelete: SetNull)
  resolvedAt        DateTime?
  overdueNotifiedAt DateTime?                      // job appeal-overdue đã nhắc GV nề nếp (D-56)
  createdAt         DateTime            @default(now())   // luôn ghi bằng clock.now(); quá hạn khi now − createdAt > 48h
  updatedAt         DateTime            @updatedAt
  @@index([status, createdAt])
  @@index([classId, createdAt])
  @@index([evaluationId])
  // Mỗi dòng tối đa 1 đề nghị OPEN: index một phần appeal_one_open (§3.1)
}

model PushSubscription {
  id        String   @id @default(uuid()) @db.Uuid
  userId    String   @db.Uuid
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  endpoint  String   @unique
  p256dh    String
  auth      String
  createdAt DateTime @default(now())
  @@index([userId])
}

model TimetableSlot {                        // Lịch — chỉ để xem (D-45)
  id          String     @id @default(uuid()) @db.Uuid
  classId     String     @db.Uuid
  class       Class      @relation(fields: [classId], references: [id], onDelete: Cascade)
  dayOfWeek   Int                        // 2..7 (Thứ 2..Thứ 7)
  session     DaySession                 // MORNING (tiết 1..5) | AFTERNOON (tiết 1..4)
  period      Int
  subject     String
  teacherId   String?    @db.Uuid               // GV dạy (tùy chọn) — chỉ để hiển thị/tra cứu, không gắn quyền gì
  teacherName String?                           // bản chụp tên GV để hiển thị
  updatedAt   DateTime   @updatedAt
  @@unique([classId, dayOfWeek, session, period])   // lưu trùng ô = ghi đè (upsert)
}

model LeaveRequest {                         // "Ra ngoài" — 1 đơn xin ra ngoài hoặc 1 lượt ra ngoài không có đơn (D-36..D-44)
  id                    String      @id @default(uuid()) @db.Uuid
  studentId             String      @db.Uuid
  student               User        @relation("LeaveStudent", fields: [studentId], references: [id], onDelete: Cascade)
  classId               String?     @db.Uuid          // bản chụp lớp của HS lúc tạo — quyết định phạm vi GVCN/Lớp trưởng
  class                 Class?      @relation(fields: [classId], references: [id], onDelete: SetNull)
  reason                String                         // 1..500 ký tự sau trim
  plannedOutAt          DateTime                       // giờ đi dự kiến
  plannedReturnAt       DateTime                       // giờ về dự kiến (> plannedOutAt)
  status                LeaveStatus @default(PENDING)
  isAdHoc               Boolean     @default(false)    // true = "Không có đơn" (D-41): tạo ở cổng, status APPROVED, đã ra ngay
  createdById           String?     @db.Uuid           // HS / Lớp trưởng / GVCN / Admin / Bảo vệ (ad-hoc)
  createdByName         String                         // bản chụp
  decidedById           String?     @db.Uuid           // người duyệt/từ chối (GVCN lớp đó hoặc Admin)
  decidedByName         String?
  decidedAt             DateTime?
  decisionNote          String?                        // bắt buộc khi REJECTED
  cancelledById         String?     @db.Uuid
  cancelledAt           DateTime?
  outAt                 DateTime?                      // giờ ra thật (lúc bấm "Đã ra")
  outConfirmedById      String?     @db.Uuid
  outConfirmedByName    String?                        // bản chụp người bấm "Đã ra"
  returnedAt            DateTime?                      // giờ về thật (GVCN/Admin có thể nhập lùi — D-40)
  returnConfirmedAt     DateTime?                      // lúc bấm "Đã về" (tính cửa sổ hoàn tác)
  returnConfirmedById   String?     @db.Uuid
  returnConfirmedByName String?
  overdueNotifiedAt     DateTime?                      // job đã báo "Quá giờ chưa về" (chỉ báo 1 lần — D-42)
  acknowledgedById      String?     @db.Uuid           // GVCN/Admin bấm "Đã biết" cho bản ghi không có đơn
  acknowledgedAt        DateTime?
  createdAt             DateTime    @default(now())
  updatedAt             DateTime    @updatedAt
  @@index([studentId, createdAt])
  @@index([classId, status, createdAt])
  @@index([createdById, createdAt])
  @@index([createdAt])                                 // job lưu giữ 12 tháng (D-44)
  // + index một phần "đang ở ngoài", "đã duyệt chưa ra" và các CHECK — SQL §3.1
}

model Announcement {
  id        String   @id @default(uuid()) @db.Uuid
  title     String
  body      String
  priority  Priority @default(NORMAL)
  pinned    Boolean  @default(false)
  classId   String?  @db.Uuid               // null = cả trường
  class     Class?   @relation(fields: [classId], references: [id], onDelete: Cascade)
  authorId  String?  @db.Uuid
  authorName String                          // bản chụp
  reads     AnnouncementRead[]
  attachments AnnouncementAttachment[]      // tệp đính kèm (D-109)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@index([classId, createdAt])
}

model AnnouncementAttachment {          // tối đa 5 tệp/thông báo, mỗi tệp ≤ 10 MB (D-109)
  id             String       @id @default(uuid()) @db.Uuid
  announcementId String       @db.Uuid
  announcement   Announcement @relation(fields: [announcementId], references: [id], onDelete: Cascade)
  fileName       String
  mimeType       String
  size           Int
  storageKey     String                    // trong STORAGE_DIR, tải qua Signed URL (§4)
  createdAt      DateTime     @default(now())
  @@index([announcementId])
}

model AnnouncementRead {
  announcementId String       @db.Uuid
  announcement   Announcement @relation(fields: [announcementId], references: [id], onDelete: Cascade)
  userId         String       @db.Uuid
  user           User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  readAt         DateTime     @default(now())
  @@id([announcementId, userId])
}
```

### 3.1 Ràng buộc SQL bổ sung (viết tay trong migration)

```sql
-- Evaluation: đúng 1 đối tượng theo tab; điểm trong [0, maxScore]
ALTER TABLE "Evaluation" ADD CONSTRAINT evaluation_target CHECK (
  ("tab"='DORM'  AND "roomId"  IS NOT NULL AND "areaId" IS NULL AND "classId" IS NULL) OR
  ("tab"='AREA'  AND "areaId"  IS NOT NULL AND "roomId" IS NULL AND "classId" IS NULL) OR
  ("tab"='CLASS' AND "classId" IS NOT NULL AND "roomId" IS NULL AND "areaId"  IS NULL));
ALTER TABLE "Evaluation" ADD CONSTRAINT evaluation_score CHECK ("score" >= 0 AND "score" <= "maxScore");
ALTER TABLE "Criterion"  ADD CONSTRAINT criterion_max CHECK ("maxScore" > 0 AND "maxScore" <= 100 AND mod("maxScore" * 4, 1) = 0);
ALTER TABLE "DeductionLevel" ADD CONSTRAINT deduction_points CHECK ("points" > 0 AND "points" <= 100 AND mod("points" * 4, 1) = 0);
-- Tên lớp duy nhất (không phân biệt hoa thường) trong các lớp chưa xóa
CREATE UNIQUE INDEX class_name_active ON "Class"(lower("name")) WHERE "deletedAt" IS NULL;
-- Tên không phân biệt hoa thường (cộng thêm @unique của Prisma; lớp chặn cuối khi hai request đến cùng lúc)
CREATE UNIQUE INDEX scoring_category_name_active ON "ScoringCategory"(lower("name")) WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX scoring_target_name_active ON "ScoringTarget"("categoryId", lower("name")) WHERE "deletedAt" IS NULL;
-- Đề nghị xem lại (D-47..D-56)
ALTER TABLE "Appeal" ADD CONSTRAINT appeal_reason CHECK (char_length("reason") BETWEEN 1 AND 500);
ALTER TABLE "Appeal" ADD CONSTRAINT appeal_resolution CHECK (
  ("status"='OPEN'     AND "resolvedAt" IS NULL     AND "newScore" IS NULL) OR
  ("status"='ACCEPTED' AND "resolvedAt" IS NOT NULL AND "newScore" IS NOT NULL) OR
  ("status"='REJECTED' AND "resolvedAt" IS NOT NULL AND "newScore" IS NULL AND "resolutionNote" IS NOT NULL));
-- Mỗi dòng điểm tối đa 1 đề nghị đang chờ (D-47) — chặn cả GVCN và Lớp trưởng gửi cùng lúc
CREATE UNIQUE INDEX appeal_one_open ON "Appeal"("evaluationId") WHERE "status" = 'OPEN';
-- Job appeal-overdue: đề nghị đang chờ chưa nhắc, theo thời điểm gửi (D-56)
CREATE INDEX appeal_overdue_due ON "Appeal"("createdAt") WHERE "status" = 'OPEN' AND "overdueNotifiedAt" IS NULL;
-- Chỉ giáo viên mới là Giáo viên phụ trách nề nếp (D-49)
ALTER TABLE "User" ADD CONSTRAINT user_discipline_teacher CHECK (NOT "isDisciplineTeacher" OR "role" = 'TEACHER');
-- Lịch: tiết hợp lệ
ALTER TABLE "Announcement" ADD CONSTRAINT announcement_text CHECK (char_length("title") BETWEEN 1 AND 200 AND char_length("body") BETWEEN 1 AND 5000);
ALTER TABLE "TimetableSlot" ADD CONSTRAINT timetable_slot CHECK (
  "dayOfWeek" BETWEEN 2 AND 7 AND (
   ("session"='MORNING' AND "period" BETWEEN 1 AND 5) OR ("session"='AFTERNOON' AND "period" BETWEEN 1 AND 4)));
-- Ra ngoài (D-36..D-44)
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_planned CHECK ("plannedReturnAt" > "plannedOutAt");
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_reason CHECK (char_length("reason") BETWEEN 1 AND 500);
-- Trạng thái nhất quán với các mốc duyệt/hủy
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_status_fields CHECK (
  ("status"='PENDING'   AND "decidedAt" IS NULL AND "cancelledAt" IS NULL AND NOT "isAdHoc") OR
  ("status"='APPROVED'  AND "cancelledAt" IS NULL AND ("isAdHoc" OR "decidedAt" IS NOT NULL)) OR
  ("status"='REJECTED'  AND "decidedAt" IS NOT NULL AND "decisionNote" IS NOT NULL AND "cancelledAt" IS NULL AND NOT "isAdHoc") OR
  ("status"='CANCELLED' AND "cancelledAt" IS NOT NULL AND NOT "isAdHoc"));
-- "Không có đơn": luôn APPROVED, không có người duyệt, đã ra; "Đã biết" chỉ dành cho bản ghi này
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_adhoc CHECK (NOT "isAdHoc" OR ("status"='APPROVED' AND "decidedAt" IS NULL AND "outAt" IS NOT NULL));
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_ack_adhoc CHECK ("acknowledgedAt" IS NULL OR "isAdHoc");
-- Chỉ đơn đã duyệt mới ra được; về phải sau khi ra; mỗi mốc ở cổng luôn kèm người bấm
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_out_approved CHECK ("outAt" IS NULL OR "status"='APPROVED');
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_return_after_out CHECK ("returnedAt" IS NULL OR ("outAt" IS NOT NULL AND "returnedAt" >= "outAt"));
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_out_confirmer CHECK (("outAt" IS NULL) = ("outConfirmedByName" IS NULL));
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_return_confirmer CHECK (
  ("returnedAt" IS NULL) = ("returnConfirmedByName" IS NULL) AND ("returnedAt" IS NULL) = ("returnConfirmedAt" IS NULL));
-- Mỗi HS tối đa 1 lượt "đang ở ngoài" (chặn cả hai Bảo vệ bấm cùng lúc)
CREATE UNIQUE INDEX leave_one_outside ON "LeaveRequest"("studentId") WHERE "outAt" IS NOT NULL AND "returnedAt" IS NULL;
-- Màn cổng + job quá giờ: các lượt đang ở ngoài, theo giờ về dự kiến
CREATE INDEX leave_outside_due ON "LeaveRequest"("plannedReturnAt") WHERE "outAt" IS NOT NULL AND "returnedAt" IS NULL;
-- Màn cổng: đơn đã duyệt chưa ra, theo giờ đi dự kiến
CREATE INDEX leave_approved_waiting ON "LeaveRequest"("plannedOutAt") WHERE "status"='APPROVED' AND "outAt" IS NULL;
```

Đã bỏ (D-35, D-36): các index/CHECK của `AttendanceSession`/`AttendanceRequest`. Bảng `SchoolSetting` (chỉ dùng cho giờ học) cũng đã bỏ (D-45).

### 3.2 Kho file — thư mục riêng tư trên máy chủ (D-23)

- Giao diện `ObjectStorage { put(key, data, mime): Promise<void>; signGetUrl(key, opts?: { downloadName?: string }): string; open(key): Promise<StoredObject | null>; delete(key): Promise<void>; deleteMany(keys): Promise<void>; deletePrefix(prefix): Promise<number> }`. Adapter mặc định `LocalDiskStorage(rootDir = STORAGE_DIR)`; test dùng `InMemoryStorage`.
- Khóa (đường dẫn tương đối trong `STORAGE_DIR`): `evaluations/{yyyy}/{mm}/{uuid}.jpg` · `appeals/{yyyy}/{mm}/{uuid}.jpg` (kho file chỉ còn ảnh chấm điểm và ảnh bằng chứng — Tài liệu/Bài tập đã bỏ theo D-35). Khóa chỉ gồm `[a-z0-9._/-]`, không có `..`; đường dẫn tuyệt đối sau khi `resolve` phải nằm trong `STORAGE_DIR` (chống path traversal).
- Thư mục **không** được web server phục vụ trực tiếp. Đọc file **chỉ** qua Signed URL `GET /api/v1/files/<key>?exp=<unix>&sig=<hex>` với `sig = HMAC-SHA256(FILE_URL_SECRET, key + '\n' + exp)` (có tham số tên tải về `&name=` thì ký thêm `'\n' + name` — D-117), hạn **10 phút**, do API cấp **sau khi** kiểm tra quyền trên bản ghi chứa key. Route `/files` kiểm tra chữ ký (so sánh `timingSafeEqual`), hết hạn/sai ⇒ `403 invalid_signature`; trả đúng `Content-Type`, hỗ trợ `Range`, `Cache-Control: private, max-age=600`.
- Ghi file: ghi vào file tạm cùng thư mục rồi `rename` (tránh file dở dang); tạo thư mục con khi cần.
- Sao lưu: thư mục `STORAGE_DIR` được sao lưu cùng lịch với `pg_dump`.

---

## 4. Quy ước API

- Tiền tố `/api/v1`. JSON. Thời gian ISO-8601 UTC. Số thập phân trả về dạng `number`.
- **Xác thực:** cookie `sid` (httpOnly, `SameSite=Lax`, `Secure` ở production, `Path=/`, 30 ngày). Mọi request thay đổi dữ liệu (POST/PUT/PATCH/DELETE) phải có header `X-App: sotd` — chặn CSRF vì trình duyệt không gửi header tùy biến cross-site mà không qua preflight CORS (API không bật CORS cho origin lạ).
- **Lỗi:** `{ "error": { "code": "snake_case", "message": "Tiếng Việt cho người dùng", "details"?: any } }`. Mã chung: `unauthenticated` 401, `email_unverified` 403, `account_inactive` 403, `forbidden` 403, `not_found` 404, `validation_failed` 400, `conflict` 409, `rate_limited` 429, `payload_too_large` 413, `csrf_header_missing` 403 (request ghi dữ liệu thiếu `X-App: sotd`), `ai_failed` 502, `ai_timeout` 504. Chấm điểm: `invalid_signature` 403, `invalid_image` 400, `auto_score_disabled` 403, `edit_window_expired` 403 (D-34), `batch_conflict` 409; `rate_limited` kèm `details.retryAt`. Đề nghị xem lại (§5.5): `not_appealable` 400 (Nhắc nhở / điểm tối đa / dòng đã được xem lại), `appeal_exists` 409 (đã có đề nghị đang chờ — `message` "Dòng này đã có đề nghị, do <Lớp trưởng\|GVCN> gửi lúc HH:mm", `details: {appealId, submitterKind, createdAt}`), `appeal_window_closed` 409 (hết tuần chấm), `already_resolved` 409, `own_appeal` 403, `appeal_locked` 403 (D-52); GV phụ trách nề nếp: `not_active_teacher` 400; Web Push: `push_disabled` 503. Báo cáo: `week_out_of_range` 400. Ra ngoài (§5.8): `invalid_leave_times` 400 (kèm `details.reason`: `return_before_out` \| `out_in_past` \| `out_too_far` \| `too_long`), `student_not_in_scope` 403, `too_many_open_leaves` 409, `leave_not_pending` 409, `leave_expired` 409, `leave_not_started` 409, `leave_not_approved` 409, `student_already_out` 409, `not_out` 409, `already_returned` 409, `undo_window_expired` 403, `not_ad_hoc` 409, `student_not_found` 404, `leave_not_cancellable` 409, `invalid_return_time` 400, `nothing_to_undo` 409. Lịch: `class_required` 400, `invalid_teacher` 400. Mật khẩu (§5.1): dùng lại `otp_invalid`, `otp_expired`, `otp_too_many_attempts` (đặt lại mật khẩu dùng chung với xác nhận email), `invalid_password`, `cannot_modify_self`, `target_deleted`, `rate_limited`; không thêm mã mới.
- **Guard** (Fastify `preHandler`): `requireAuth` (có phiên) → `requireVerified` → `requireActive` → `requireCap(cap)` / kiểm tra phạm vi trong service.
- **Phân trang:** danh sách dài dùng `?page=1&pageSize=20` → `{ items, total }`.

### 4.1 Danh mục endpoint

**Công khai & xác thực (Module A)**

| Method      | Path                                      | Quyền                                                                                                | Ghi chú                                                                                                                                      |
| ----------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| GET         | `/public/classes`                         | công khai                                                                                            | `[{id,name}]` cho form đăng ký                                                                                                               |
| GET         | `/files/<key>?exp=&sig=`                  | chữ ký hợp lệ (không cần cookie)                                                                     | trả file từ kho (§3.2); sai/hết hạn ⇒ `403 invalid_signature`                                                                                |
| POST        | `/auth/register`                          | công khai                                                                                            | `{fullName, role: STUDENT\|TEACHER, classId?, email, password, acceptPrivacy: true}` (D-73) → 201, tạo `UNVERIFIED`, gửi OTP, **đặt cookie** |
| POST        | `/auth/verify-email`                      | auth, `UNVERIFIED`                                                                                   | `{code}` → `PENDING`                                                                                                                         |
| POST        | `/auth/resend-otp`                        | auth, `UNVERIFIED`                                                                                   | chờ 60 giây giữa 2 lần                                                                                                                       |
| POST        | `/auth/login`                             | công khai                                                                                            | `{email,password}` → cookie + `me`. HS thuộc lớp đã xóa ⇒ `403 class_deleted` (D-06)                                                         |
| POST        | `/auth/logout`                            | auth                                                                                                 | xóa phiên hiện tại                                                                                                                           |
| GET         | `/auth/me`                                | auth                                                                                                 | `{user, capabilities, homeroomClasses}`                                                                                                      |
| GET/PUT     | `/students/:id/profile`                   | `viewStudentProfiles` — xem/sửa hồ sơ học sinh (GVCN lớp đó, Admin-level; D-106)                     |
| GET         | `/account/profile`                        | HS — hồ sơ của chính mình (chỉ đọc)                                                                  |
| GET         | `/classes/:id/students/export`            | `viewStudentProfiles` — Xuất Excel danh sách lớp kèm hồ sơ                                           |
| POST/DELETE | `/announcements/:id/attachments[/:attId]` | `manageAcademics` — đính kèm tệp (multipart, ≤ 10 MB, tối đa 5 tệp; kiểm đuôi và magic bytes; D-109) |
| POST        | `/auth/password/forgot`                   | công khai                                                                                            | `{email}` → luôn `204` (không lộ email nào đã đăng ký); gửi mã đặt lại nếu email có tài khoản (D-69)                                         |
| POST        | `/auth/password/reset`                    | công khai                                                                                            | `{email, code, newPassword}` → `204`, hủy mọi phiên của người đó (D-69)                                                                      |
| GET         | `/public/app-info`                        | công khai                                                                                            | `AppInfoDto` = `{aiProvider, privacyContact}` cho trang `/quyen-rieng-tu` (§5.11)                                                            |

**Tài khoản**

| Method | Path                        | Quyền                                                                                                                                                                               |
| ------ | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PATCH  | `/account`                  | auth (cả khi chưa active) — `{fullName}`                                                                                                                                            |
| POST   | `/account/resubmit`         | auth, `REJECTED`, chưa xóa — theo `canResubmit`                                                                                                                                     |
| DELETE | `/account`                  | active — `{password}` → xóa mềm + hủy mọi phiên                                                                                                                                     |
| POST   | `/account/password`         | active — `{currentPassword, newPassword}` → `204`, hủy mọi phiên khác (thiết bị đang dùng vẫn đăng nhập) (D-69)                                                                     |
| —      | ~~`/account/class-change`~~ | Đã bỏ (D-88)                                                                                                                                                                        |
| GET    | `/push/vapid-public-key`    | auth → `{publicKey: string \| null}` (`null` = máy chủ chưa bật Web Push)                                                                                                           |
| POST   | `/push/subscriptions`       | đã xác nhận email, chưa xóa (`requireVerified` — bật được ở màn Chờ duyệt, D-54) — `{endpoint, keys:{p256dh,auth}}` → 204; push tắt ⇒ `503 push_disabled`; tối đa 10 thiết bị/người |
| DELETE | `/push/subscriptions`       | auth — `{endpoint}` (chỉ xóa subscription của mình) → 204                                                                                                                           |

**Quản lý (Module D)**

| Method                | Path                                                     | Quyền                                                                                                                                                               |
| --------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET                   | `/approvals/users?status=PENDING\|REJECTED`              | Admin (toàn trường) / GVCN (HS lớp CN)                                                                                                                              |
| POST                  | `/approvals/users/:id/approve` · `/reject`               | như trên                                                                                                                                                            |
| —                     | ~~`/approvals/class-changes`~~                           | Đã bỏ (D-88)                                                                                                                                                        |
| —                     | ~~`/approvals/class-changes/:id/*`~~                     | Đã bỏ (D-88)                                                                                                                                                        |
| GET/POST/PATCH/DELETE | `/criteria[/:id]`                                        | GET: `score`; ghi: Admin                                                                                                                                            |
| GET/POST/PATCH/DELETE | `/classes[/:id]`                                         | GET: active (chỉ lớp chưa xóa; Admin thêm `?includeDeleted=true`); ghi: Admin. GET trả `studentCount` (HS `ACTIVE`, chưa xóa). DELETE = xóa mềm (§5.7)              |
| POST                  | `/classes/:id/restore`                                   | Admin — mở lại lớp đã xóa (`409 class_name_taken` nếu đã có lớp cùng tên)                                                                                           |
| PUT                   | `/classes/:id/homeroom`                                  | Admin — `{teacherId\|null}`                                                                                                                                         |
| PUT                   | `/classes/:id/monitor`                                   | Admin, GVCN của lớp — `{studentId\|null}`; HS phải `ACTIVE` và thuộc lớp (`400 student_not_in_class`)                                                               |
| GET                   | `/classes/:id/delete-impact`                             | Admin → `{students, evaluations}`                                                                                                                                   |
| GET                   | `/teachers?q=`                                           | Admin-level — danh sách GV active (chọn GVCN ở Quản lý lớp học: chỉ GV vai trò `HOMEROOM_TEACHER` — D-100, D-105)                                                   |
| GET                   | `/import/:kind/template`                                 | Quyền thêm của màn (D-90) — file mẫu `.xlsx`; `kind` = classes, studentProfiles, targets, criteria (kèm `?categoryId=`), redFlags, disciplineTeachers               |
| POST                  | `/import/:kind/preview`                                  | như trên — multipart `.xlsx` → số lượng thêm/cập nhật + lỗi và cảnh báo từng dòng                                                                                   |
| POST                  | `/import/:kind/commit`                                   | như trên — cùng file → thực hiện trong 1 transaction (còn lỗi thì không nhập gì; cảnh báo cần `acknowledgeWarnings`)                                                |
| GET                   | `/admin/students?q=&redFlag=true`                        | Admin — HS `ACTIVE`; bộ lọc `redFlag=true` chỉ liệt kê HS đang là Cờ đỏ                                                                                             |
| PUT                   | `/admin/students/:id/red-flag`                           | Admin — `{value: boolean}`                                                                                                                                          |
| GET                   | `/admin/discipline-teachers?q=&flagged=true`             | Admin (`manageOrg`) — GV `ACTIVE` chưa xóa (tối đa 50) `[{id, fullName, email, isDisciplineTeacher}]`; `flagged=true` chỉ GV phụ trách nề nếp (D-49)                |
| PUT                   | `/admin/discipline-teachers/:id`                         | Admin — `{value: boolean}`; không phải GV `ACTIVE` chưa xóa ⇒ `400 not_active_teacher`; id lạ ⇒ `404`                                                               |
| GET                   | `/admin/users?q=&role=&status=&classId=&page=&pageSize=` | Admin (`manageOrg`) — mọi tài khoản; `status` thêm `LOCKED`, `DELETED` (D-30)                                                                                       |
| PUT                   | `/admin/users/:id/role`                                  | Admin — `{role, classId?}` (D-30)                                                                                                                                   |
| POST                  | `/admin/users/:id/lock` · `/unlock` · `/restore`         | Admin — khóa (hủy mọi phiên) / mở khóa / khôi phục tài khoản đã xóa (D-30)                                                                                          |
| POST                  | `/admin/users/:id/reset-password`                        | Admin — quy tắc quyền như khóa (D-30); sinh mật khẩu tạm 10 ký tự, hủy mọi phiên của người đó → `{temporaryPassword}` (`TemporaryPasswordDto`, hiện một lần — D-69) |
| DELETE                | `/admin/users/:id`                                       | Admin — xóa mềm, giải phóng chức vụ (D-30)                                                                                                                          |

Quy tắc quản lý tài khoản (D-30): chỉ `ADMIN` cấp/thu hồi `ADMIN` và khóa/xóa tài khoản `ADMIN` (`canAssignRole` ở shared); mọi Admin-level cấp/thu hồi được `GUARD` (Bảo vệ — D-39), đổi sang `GUARD` xử lý như đổi khỏi `STUDENT`/`TEACHER` (xóa lớp, Cờ đỏ, giải phóng GVCN); không ai đổi vai trò/khóa/xóa chính mình (`400 cannot_modify_self`); không bao giờ còn 0 `ADMIN` (`409 last_admin`, kể cả hai Admin cùng hạ nhau); khóa/xóa hủy mọi phiên; xóa giải phóng chức vụ (GVCN, Lớp trưởng) giống tự xóa tài khoản.

**Nội dung chấm & Chấm điểm (Module B, D-92..D-98)**

| Method                | Path                                                                  | Quyền                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET                   | `/scoring/categories`                                                 | `score` ∨ `viewDisciplineSummary` ∨ `manageCriteria` — nội dung chưa xóa (tab chấm, bộ lọc)                                                                                                                                                                                                                                                                                                                                                         |
| GET/POST/PATCH/DELETE | `/scoring/categories/list` (+`/export`) · `/scoring/categories[/:id]` | `manageCriteria` — xóa: chưa có phiếu ⇒ xóa thật, có ⇒ `deletedAt`; đổi `targetKind` khi đã có phiếu ⇒ `409 category_in_use`                                                                                                                                                                                                                                                                                                                        |
| GET                   | `/scoring/categories/:id/criteria`                                    | như trên — `CriterionDto[]` kèm `levels` (phiếu chấm và nút **Xem tiêu chí**)                                                                                                                                                                                                                                                                                                                                                                       |
| GET/POST/PATCH/DELETE | `/scoring/targets/list` (+`/export`) · `/scoring/targets[/:id]`       | `manageCriteria` — đối tượng của nội dung CUSTOM (CLASS ⇒ `400 category_is_class`)                                                                                                                                                                                                                                                                                                                                                                  |
| GET/POST/PATCH/DELETE | `/criteria/list` (+`/export`, 1 dòng/mức) · `/criteria[/:id]`         | `manageCriteria` — `levels` gửi kèm thay toàn bộ mức                                                                                                                                                                                                                                                                                                                                                                                                |
| GET                   | `/scoring/targets?categoryId=&q=`                                     | `score` → `[{id, name, className, todayCount}]` (CLASS: lớp; CUSTOM: bỏ đối tượng `scoringEnabled=false`)                                                                                                                                                                                                                                                                                                                                           |
| POST                  | `/scoring/batches`                                                    | `score` — xem §5.2; `201` (mới) / `200` (gửi lại cùng `batchId` của chính mình, trả kết quả cũ) / `409 batch_conflict` (`batchId` của người khác)                                                                                                                                                                                                                                                                                                   |
| GET                   | `/scoring/history?weekStart=&categoryId=&page=&pageSize=`             | `score` — dòng trong tuần (mọi người chấm), cờ `mine`, `canEdit`; `pageSize` mặc định 50, tối đa 100 → `{items,total}`                                                                                                                                                                                                                                                                                                                              |
| GET                   | `/evaluations/:id`                                                    | `score` — chi tiết + Signed URL ảnh (HS/GVCN xem dòng của lớp qua `/results/:id`)                                                                                                                                                                                                                                                                                                                                                                   |
| PATCH                 | `/evaluations/:id`                                                    | người chấm của dòng **trong 24 giờ kể từ `createdAt`**, hoặc Admin (mọi lúc) — `{levels?: {levelId, quantity}[], extra?, note?, image?: base64}`, điểm tính lại từ bản chụp `details`; quá hạn ⇒ `403 edit_window_expired` (D-34); hết tuần chấm ⇒ `403 appeal_window_closed` (D-118); dòng có đề nghị (mọi trạng thái) ⇒ người chấm `403 appeal_locked`, Admin vẫn sửa (D-52, D-118); kiểm quyền và ghi trong transaction khóa dòng (`FOR UPDATE`) |
| DELETE                | `/evaluations/:id`                                                    | Admin (`manageOrg`) — xóa mọi dòng điểm (D-33)                                                                                                                                                                                                                                                                                                                                                                                                      |
| POST                  | `/scoring/undo`                                                       | người chấm — `{evaluationIds}`                                                                                                                                                                                                                                                                                                                                                                                                                      |
| GET                   | `/reports/weekly?weekStart=` (+`/export`)                             | `viewDisciplineSummary` — `WeeklyRankingDto`: xếp hạng theo **tổng điểm trừ** (thấp ⇒ hạng cao), mỗi nội dung một cột, nhóm THCS / THPT / Khác (D-96)                                                                                                                                                                                                                                                                                               |

**Kết quả & Đề nghị xem lại (Module C)**

| Method | Path                                                                      | Quyền                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/results?weekStart=&tab=ALL\|DORM\|AREA\|CLASS&page=&pageSize=&classId=` | `viewOwnClassResults` — HS/Cờ đỏ/Lớp trưởng: lớp mình (`classId` khác ⇒ 403); GVCN: lớp CN (`classId` mặc định lớp CN đầu tiên theo tên, lớp khác ⇒ 403). Dòng của lớp, phòng thuộc lớp, khu vực thuộc lớp (gán hiện tại) trong tuần → `{items,total}`; mỗi dòng kèm `appeal` (đề nghị đang chờ, nếu không có thì lần xử lý gần nhất; có `canWithdraw`), `appealBlock`, `canAppeal`, `adjustedByAppeal`; `scorerName`, tên người gửi/xử lý = `null` khi người xem là HS (D-53) |
| GET    | `/results/:id`                                                            | như trên (dòng phải thuộc lớp người xem được) — chi tiết + Signed URL ảnh dòng + ảnh bằng chứng                                                                                                                                                                                                                                                                                                                                                                                |
| POST   | `/appeals`                                                                | `submitAppeals` — GVCN cho dòng của lớp CN, Lớp trưởng cho dòng của lớp mình (D-47); `{evaluationId, reason, evidence?: base64}` → 201; `400 not_appealable`, `409 appeal_exists`, `409 appeal_window_closed`                                                                                                                                                                                                                                                                  |
| DELETE | `/appeals/:id`                                                            | người gửi hoặc GVCN của `Appeal.classId`, khi `OPEN` (`409 already_resolved`) → 204 (xóa cả ảnh bằng chứng)                                                                                                                                                                                                                                                                                                                                                                    |
| GET    | `/appeals?status=OPEN\|RESOLVED&page=&pageSize=`                          | `viewAppeals` (GV nề nếp, Admin-level — toàn trường) → `{items,total}`; mỗi đề nghị kèm `overdue`, `canResolve`; `OPEN` sắp cũ nhất trước                                                                                                                                                                                                                                                                                                                                      |
| GET    | `/appeals/:id`                                                            | `viewAppeals` + Signed URL ảnh gốc & bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                |
| POST   | `/appeals/:id/accept`                                                     | `handleAppeals` (GV nề nếp, `ADMIN` — D-48; Hiệu trưởng/Phó HT ⇒ 403) — `{newScore, note?}`; đề nghị mình gửi ⇒ `403 own_appeal`                                                                                                                                                                                                                                                                                                                                               |
| POST   | `/appeals/:id/reject`                                                     | như trên — `{note}` (bắt buộc)                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

**Báo cáo**

| Method | Path                                | Quyền                                                                                                                                                                                                                                 |
| ------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/reports/weeks`                    | `viewReports` → `{ weeks: [{weekStart, weekEnd, isCurrent}] (mới nhất trước), defaultWeek, keptFrom }` — tuần theo `reportWeeks(now)` (D-58)                                                                                          |
| GET    | `/reports/weekly?weekStart=`        | `viewReports` → `{ weekStart, weekEnd, openAppeals, rows: [{rank, classId, className, homeroomTeacherName, classScore, areaScore, dormScore, total}] }`; tuần ngoài `reportWeeks(now)` (kể cả chưa bắt đầu) ⇒ `400 week_out_of_range` |
| GET    | `/reports/weekly/export?weekStart=` | `viewReports` → `.xlsx` 2 sheet; cùng kiểm tra tuần                                                                                                                                                                                   |

**Học vụ (Module E)**

| Method            | Path                                                                                                                                | Quyền                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET               | `/timetable?classId=`                                                                                                               | `viewAcademics` — HS chỉ lớp mình (lớp khác ⇒ `403`); nhân sự bắt buộc `classId` (`400 class_required`) → ô `{dayOfWeek, session, period, subject, teacherName}`                                                                                                                                                                                                                                                                                                                                                                 |
| PUT               | `/timetable/classes/:classId`                                                                                                       | `isAdmin` — `{slots: [{dayOfWeek, session, period, subject, teacherId\|null}]}` ≤ 54 ô, không trùng ô; thay toàn bộ lịch lớp trong một transaction; `teacherId` sai ⇒ `400 invalid_teacher` + `details.cells`; lớp không có/đã xóa ⇒ `404 not_found` → `TimetableDto`                                                                                                                                                                                                                                                            |
| GET               | `/timetable/teachers`                                                                                                               | `isAdmin` → `[{id, fullName, email}]`, toàn bộ GV hợp lệ (`TIMETABLE_TEACHER_ROLES`)                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| GET               | `/leave-requests?view=mine\|created\|class\|all&state=ALL\|PENDING\|APPROVED\|OUTSIDE\|FINISHED&classId=&from=&to=&page=&pageSize=` | `viewLeave` theo phạm vi §5.8 (`mine`: HS; `created`: mọi HS (xem lại đơn mình tạo); `class`: GVCN — lớp CN, `classId` tùy chọn; `all`: Admin) → `{items, total}`; mỗi item kèm `state`, `lateMinutes`, cờ `canApprove/canReject/canCancel/canConfirmOut/canConfirmReturn/canUndoOut/canUndoReturn/canAcknowledge`; `from`/`to` = ngày VN của giờ đi dự kiến (khoảng ≤ 92 ngày; mặc định 30 ngày gần nhất khi `view ∈ {class, all}` và `state ∈ {ALL, FINISHED}`); sắp xếp theo `compareLeaveForList` (Quá giờ chưa về đứng đầu) |
| GET               | `/leave-requests/:id`                                                                                                               | người xem được đơn (§5.8)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| GET               | `/leave-requests/students?q=`                                                                                                       | người tạo được đơn cho HS khác — Lớp trưởng: bạn cùng lớp; GVCN: HS lớp CN; Admin, Bảo vệ: mọi HS `ACTIVE` → `[{id, fullName, className}]` (tối đa 20)                                                                                                                                                                                                                                                                                                                                                                           |
| POST              | `/leave-requests`                                                                                                                   | `requestLeave` (cho mình) / `requestLeaveForClassmates` (bạn cùng lớp) / `approveLeave` (HS trong phạm vi) — `{studentId?, reason, plannedOutAt, plannedReturnAt}` → 201; người tạo có quyền duyệt HS đó ⇒ đơn `APPROVED` ngay (D-37)                                                                                                                                                                                                                                                                                            |
| POST              | `/leave-requests/:id/approve` · `/reject`                                                                                           | `approveLeave` (GVCN lớp của đơn / Admin) — approve `{note?}`; reject `{note}` bắt buộc; chỉ đơn `PENDING` (`409 leave_not_pending`); approve khi đã qua giờ về dự kiến ⇒ `409 leave_expired`                                                                                                                                                                                                                                                                                                                                    |
| POST              | `/leave-requests/:id/cancel`                                                                                                        | người tạo hoặc HS của đơn khi `PENDING`; GVCN lớp đó / Admin khi `PENDING` hoặc `APPROVED` chưa ra (D-38)                                                                                                                                                                                                                                                                                                                                                                                                                        |
| GET               | `/leave-requests/gate?q=`                                                                                                           | `confirmGate` (GVCN: chỉ lớp CN) → `{outside: [...] (Quá giờ chưa về trước), today: [...] (đã duyệt, chưa ra, còn hạn, giờ đi dự kiến trước khi hết hôm nay VN, D-65)}`; Bảo vệ không nhận `reason` (D-43)                                                                                                                                                                                                                                                                                                                       |
| POST              | `/leave-requests/:id/out`                                                                                                           | `confirmGate` — ghi `outAt = now`, người bấm; `409 leave_not_approved` / `leave_not_started` / `leave_expired` / `student_already_out`                                                                                                                                                                                                                                                                                                                                                                                           |
| POST              | `/leave-requests/:id/return`                                                                                                        | `confirmGate` — `{at?}` (chỉ GVCN/Admin được nhập giờ về thật trong `[outAt, now]`; Bảo vệ gửi `at` ⇒ `403 forbidden`; ngoài khoảng ⇒ `400 invalid_return_time`); `409 not_out` / `already_returned`                                                                                                                                                                                                                                                                                                                             |
| POST              | `/leave-requests/:id/undo`                                                                                                          | chính người đã bấm, trong 5 phút — `{step: 'out'\|'return'}`; hoàn tác "Đã ra" của bản ghi Không có đơn ⇒ xóa bản ghi; quá hạn ⇒ `403 undo_window_expired`                                                                                                                                                                                                                                                                                                                                                                       |
| POST              | `/leave-requests/ad-hoc`                                                                                                            | `confirmGate` — `{studentId, reason, plannedReturnAt}` → 201 bản ghi "Không có đơn" (`isAdHoc`, đã ra lúc `now`) (D-41)                                                                                                                                                                                                                                                                                                                                                                                                          |
| POST              | `/leave-requests/:id/acknowledge`                                                                                                   | `approveLeave` (GVCN lớp đó / Admin) — "Đã biết" bản ghi Không có đơn (`409 not_ad_hoc`)                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| GET               | `/announcements?page=&pageSize=`                                                                                                    | `viewAcademics` → `{items (ghim trước, rồi mới nhất), total, unreadCount}`; mỗi item có `read`, `canEdit` (tác giả hoặc Admin), `className`                                                                                                                                                                                                                                                                                                                                                                                      |
| POST/PATCH/DELETE | `/announcements[/:id]`                                                                                                              | `manageAcademics` (sửa/xóa: tác giả/Admin); `classId: null` (cả trường) chỉ Admin — GV ⇒ `403 forbidden` (D-64)                                                                                                                                                                                                                                                                                                                                                                                                                  |
| POST              | `/announcements/read-all`                                                                                                           | `viewAcademics` — đánh dấu đã đọc mọi thông báo trong phạm vi                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Đã bỏ (D-35, D-36, D-45): `/attendance*`, `/attendance-requests*`, `/settings/bell-schedule`, `/documents*`, `/assignments*`, `/submissions*`, `/tasks*`, `/quizzes*`, `/admin/ai-reports*`.

---

## 5. Quy tắc nghiệp vụ chi tiết

### 5.1 Đăng ký & OTP

- Email chuẩn hóa `trim().toLowerCase()` trước mọi thao tác; trùng email → `409 email_taken`.
- Họ tên `trim()`, 1..100 ký tự. Mật khẩu ≥ 6 ký tự (tối đa 72). `classId` bắt buộc và phải tồn tại khi `role=STUDENT`; bị bỏ qua khi `role=TEACHER`.
- OTP: 6 chữ số ngẫu nhiên (`crypto.randomInt`), lưu `HMAC-SHA256(OTP_SECRET, code)`, hạn **10 phút**, tối đa **5** lần nhập sai (lần thứ 5 sai → mã vô hiệu, phải gửi lại), gửi lại tối thiểu cách **60 giây**; mã mới vô hiệu mã cũ.
- Rate limit: đăng nhập 10 lần/15 phút theo (IP+email) và tối đa `LOGIN_IP_LIMIT_MAX` (mặc định 300) lần **thất bại**/15 phút theo IP; xác minh email và gửi lại mã 20 lần/15 phút theo (IP+người dùng); gửi OTP tối đa `OTP_DAILY_LIMIT` (mặc định 10) lần/24 giờ theo (IP+email) (D-117); **đăng ký 200 lần/giờ theo IP** (D-70 — cả trường dùng chung một địa chỉ ra Internet, đợt đầu năm nhiều lớp đăng ký cùng lúc; lượt 201 trong giờ ⇒ `429 rate_limited`); quên mật khẩu 5 lần/giờ và đặt lại 10 lần/15 phút theo (IP+email). Hai trần bổ sung của D-117 đếm trong bộ nhớ một tiến trình (`lib/window-limiter.ts`). Lượt thử OTP được giành nguyên tử trước khi so mã. Quên mật khẩu gửi mã nền (lỗi SMTP chỉ ghi log, vẫn 204). Quản trị viên cuối cùng không tự xóa tài khoản được (`409 last_admin`). "IP" = `request.ip`; sau reverse proxy cần `TRUST_PROXY=true` (mặc định `false` — `X-Forwarded-For` giả bị bỏ qua).
- **Đồng ý quyền riêng tư (D-73):** đăng ký bắt buộc tick `Tôi đã đọc và đồng ý với Chính sách quyền riêng tư` (`acceptPrivacy: true`); lưu `User.privacyAcceptedAt`. Tài khoản tạo trước khi có tính năng này không bị hỏi lại.
- **Quên / đổi / đặt lại mật khẩu (D-69):**
  - Tự lấy lại: `Quên mật khẩu?` ở Đăng nhập → nhập email → mã 6 chữ số qua email (hạn 10 phút, sai tối đa 5 lần, gửi lại cách 60 giây — như OTP đăng ký) → đặt mật khẩu mới ⇒ mọi phiên cũ bị hủy. `POST /auth/password/forgot` luôn `204`. OTP tách theo `OtpPurpose` (`VERIFY_EMAIL` / `RESET_PASSWORD`): mã mục đích này không dùng được cho mục đích kia.
  - Đổi mật khẩu ở Tài khoản (`POST /account/password`): cần mật khẩu hiện tại (sai ⇒ `invalid_password`), mật khẩu mới khác mật khẩu cũ; hủy các phiên khác, giữ phiên đang dùng.
  - Quản lý bấm `Đặt lại mật khẩu` ở Quản lý › Tài khoản: sinh **mật khẩu tạm 10 ký tự** (bảng chữ không gây nhầm `ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789`), hiện **một lần**, hủy mọi phiên của người đó; dành cho HS không vào được email. Quy tắc quyền như khóa tài khoản (D-30: không tự đặt cho mình `cannot_modify_self`, không với tài khoản đã xóa `target_deleted`).

### 5.2 Chấm điểm — phiếu trừ điểm `POST /scoring/batches` (D-92..D-95)

```ts
// discriminatedUnion theo mode
SCORE:    { batchId, categoryId, targetId, mode: 'SCORE', images: string[0..3],
            items: { criterionId, levels: { levelId, quantity: int 0..1 }[],  // D-116: mỗi mức chọn tối đa 1 lần
                     extra?: { points: 0.25..10 bước 0,25, reason: 1..200 } | null }[] }   // đủ mọi tiêu chí chưa xóa của nội dung, mỗi tiêu chí đúng 1 lần
SKIP:     { batchId, categoryId, targetId, mode: 'SKIP' }
REMINDER: { batchId, categoryId, targetId, mode: 'REMINDER', images: string[0..1], note: 1..500 }
```

- `batchId` do client sinh; gửi lại khi retry ⇒ trả kết quả cũ, không tạo trùng. `targetId` của nội dung CLASS là `classId`.
- Server **luôn** đọc nội dung/tiêu chí/mức từ DB; tên, `maxScore`, mức trừ (`details`) chụp từ DB, **không** nhận điểm từ client. `levelId` không thuộc tiêu chí, thiếu/lặp tiêu chí, số lượng âm/thập phân ⇒ `400 validation_failed`, không ghi gì.
- Điểm tiêu chí = `max(0, maxScore − Σ(points × quantity) − extra)`; `deduction` (phần thực trừ) = `min(maxScore, Σ…)` (hàm thuần `criterionScore` ở `packages/shared/src/deduction.ts`). Mỗi phiếu tạo 1 `Evaluation` cho mỗi tiêu chí, lưu `details` (`EvaluationDetails`) để sửa/đề nghị xem lại không phụ thuộc cấu hình về sau.
- Ảnh: tổng trừ của phiếu > 0 ⇒ bắt buộc 1..3 ảnh; = 0 ⇒ 0..3 ảnh. JPEG (magic bytes `FF D8 FF`, sai ⇒ `400 invalid_image`).
- `SKIP`: 1 dòng/tiêu chí với `score = maxScore`, `deduction = 0`, `note = 'Không vi phạm'`, không ảnh. `REMINDER`: 1 dòng `criterionName='Nhắc nhở'`, `maxScore=0`, tối đa 1 ảnh, **bắt buộc `note`**; **không** tính vào xếp hạng (D-32). Đối tượng `scoringEnabled=false` ⇒ `400 scoring_disabled`; nội dung chưa có tiêu chí ⇒ `400 no_criteria`.
- Thứ tự: validate → lưu ảnh vào kho file → transaction tạo `ScoringBatch` + `Evaluation[]`. Transaction lỗi ⇒ xóa các file vừa lưu (best-effort). Giới hạn ảnh: mỗi chuỗi base64 `< 8_000_000` ký tự, tổng `< 12_000_000`; body limit route = 13 MB.
- Sửa cấu hình (đổi điểm trừ, xóa mức/tiêu chí) sau khi đã chấm **không** đổi phiếu cũ; xóa nội dung/đối tượng đã có phiếu ⇒ xóa mềm (lịch sử và xếp hạng cũ vẫn hiện tên).

### 5.3 Xếp hạng tuần theo điểm trừ (D-96, thay "AI chấm tự động")

- AI chấm tự động **đã bỏ** (D-93): xóa `/scoring/ai-analyze`, `AiClient`, `AiUsage`, `User.autoScore`, biến `AI_PROVIDER`/khóa nhà cung cấp AI.
- `GET /reports/weekly` trả `WeeklyRankingDto`: với mỗi lớp chưa xóa, **tổng `deduction`** theo từng nội dung (CLASS: `Evaluation.classId`; CUSTOM: lớp hiện tại của `ScoringTarget`) và `total`; tổng thấp ⇒ hạng cao, cùng tổng ⇒ cùng hạng (1,1,3). Nhóm theo `schoolLevelOf(tên lớp)`: số đầu 6–9 ⇒ THCS, 10–12 ⇒ THPT, còn lại ⇒ Khác (nhóm rỗng bị bỏ). Lớp không có phiếu vẫn có dòng (0 trừ). Xuất Excel có cột từng nội dung.
- Ví dụ: 10A1 trừ 2,0 hạng 1, 10A2 trừ 4,0 hạng 2 (nhóm THPT); 6A ở nhóm THCS.

### 5.4 Lịch sử, sửa, hoàn tác

- Lịch sử: lọc `weekStart` (tuần VN) + tab `ALL|DORM|AREA|CLASS`; mỗi dòng có `mine`.
- Sửa: người chấm của dòng **trong 24 giờ kể từ `createdAt`** (`EDIT_WINDOW_MS`, quá hạn ⇒ `403 edit_window_expired`, D-34) hoặc Admin (mọi dòng, mọi lúc, D-33); hết tuần chấm (`isAppealWindowOpen` sai) thì người chấm không sửa nữa (`403 appeal_window_closed`, D-118); dòng có đề nghị ở **bất kỳ trạng thái nào** thì người chấm không tự sửa nữa (`403 appeal_locked`, D-52, D-118); `canEdit = isAdmin || (mine && now − createdAt < 24 giờ && isAppealWindowOpen && không có đề nghị)`; mỗi dòng có cờ `adjustedByAppeal` (chỉ khi có đề nghị `ACCEPTED`; nhãn "Đã sửa qua xem lại"). Sửa mức/phát sinh mà vẫn còn điểm trừ thì phải có ảnh (`400 photos_required`, D-95); dòng đã điều chỉnh qua đề nghị giữ điểm đặt tay nếu mức/phát sinh không đổi. Xóa dòng: Admin qua `DELETE /evaluations/:id`; người chấm thường chỉ xóa qua Hoàn tác 5 phút. `score` theo `isValidScore`; gửi `image` ⇒ upload ảnh mới, gán `photoKeys=[newKey]`, rồi xóa các key cũ **không còn dòng nào khác tham chiếu**.
- Hoàn tác: UI hiện thanh **10 giây** sau khi Lưu; API chỉ xóa dòng có `scorerId = me` **và** `createdAt ≥ now − 5 phút`; dòng khác bị bỏ qua và báo `skipped`. Ảnh không còn tham chiếu bị xóa khỏi kho.
- "Lượt chấm" = một lần bấm Lưu (một `ScoringBatch`), không phải số dòng tiêu chí (D-31). "Hôm nay" (`todayCount`) = số batch khác nhau có dòng `source ≠ REMINDER` của đối tượng với `createdAt` trong ngày VN hiện tại; `0` hiển thị `chưa`.

### 5.5 Đề nghị xem lại (D-47..D-56)

- **Lớp sở hữu dòng** (theo gán hiện tại, như §5.6): tab `CLASS` ⇒ `classId`; `DORM` ⇒ `room.classId`; `AREA` ⇒ `area.classId`.
- **Người gửi (D-47):** chỉ **GVCN** (dòng của lớp CN) và **Lớp trưởng** (dòng của lớp mình) — `appealSubmitterKind(actor, ownerClassId)`. HS thường, Cờ đỏ, GV khác (kể cả GV nề nếp không chủ nhiệm lớp đó), Admin-level ⇒ `403 forbidden`. HS thường và Cờ đỏ chỉ xem Kết quả (không có nút gửi).
- **Một đề nghị đang chờ mỗi dòng:** index `appeal_one_open` (§3.1); đã có ⇒ `409 appeal_exists` với `message` = `appealPendingMessage(kind, createdAt)` ("Dòng này đã có đề nghị, do <Lớp trưởng\|GVCN> gửi lúc HH:mm", giờ VN) và `details: {appealId, submitterKind, createdAt}`. Dòng đã có đề nghị được xử lý (chấp nhận hoặc từ chối) ⇒ không gửi nữa (`400 not_appealable` "Dòng này đã được xem lại").
- **Dòng không gửi được (D-55):** `REMINDER`; `score ≥ maxScore` (kể cả `SKIP`) ⇒ `400 not_appealable`.
- **Hạn gửi (D-51):** trong tuần chấm của dòng — `now < appealWindowEnd(evaluation.createdAt)` (T2 00:00 VN sau tuần chứa `createdAt`); quá ⇒ `409 appeal_window_closed`. Thứ tự kiểm: `404` → `403 forbidden` → `appealBlockOf` (`reminder` → `full_score` → `pending` → `reviewed` → `window_closed`).
- `reason` bắt buộc (1..500 ký tự sau `trim`); ảnh bằng chứng tùy chọn (≤ 1 JPEG, cùng giới hạn ảnh chấm điểm; khóa `appeals/{yyyy}/{mm}/{uuid}.jpg`).
- Lưu: `classId` = lớp sở hữu dòng lúc gửi (bản chụp — người nhận kết quả, quyền rút), `submittedById` + `submittedByName` (bản chụp), `submitterKind` (`HOMEROOM`\|`MONITOR`), `originalScore`, `createdAt = clock.now()`.
- **Rút đề nghị:** người gửi hoặc GVCN của `Appeal.classId`, khi `OPEN` (xóa hẳn + xóa ảnh bằng chứng) ⇒ gửi lại được trong hạn; đã xử lý ⇒ `409 already_resolved`.
- **Ai thấy:** mọi người xem Kết quả của lớp (HS, Cờ đỏ, Lớp trưởng, GVCN) thấy đề nghị của dòng — trạng thái, loại người gửi, lý do, ảnh bằng chứng, kết quả. HS (kể cả Lớp trưởng) **không thấy tên** người chấm, người gửi, người xử lý (API trả `null` — D-53); GV/Admin thấy.
- **Người xử lý (D-48):** **GV phụ trách nề nếp** và **`ADMIN`**, phạm vi toàn trường. Hiệu trưởng/Phó HT chỉ xem hàng đợi (`viewAppeals`); gọi accept/reject ⇒ `403 forbidden`. GVCN và Cờ đỏ không xử lý. Không tự xử lý đề nghị mình gửi ⇒ `403 own_appeal`.
- `overdue = status=OPEN && now − createdAt > 48h` (đúng 48 giờ chưa quá hạn) → nhãn đỏ `Quá hạn`, đứng đầu hàng đợi (sắp cũ nhất trước), vẫn xử lý được. **Job `appeal-overdue`** (croner, đầu mỗi giờ, giờ VN — D-56): đề nghị `OPEN`, `overdueNotifiedAt = null`, `createdAt < now − 48h` ⇒ đặt `overdueNotifiedAt = now` (điều kiện `overdueNotifiedAt IS NULL` — chạy chồng chỉ một lần thắng) rồi Web Push tới mọi GV nề nếp; chưa có GV nề nếp vẫn đánh dấu; `ADMIN`/Hiệu trưởng không nhận.
- `accept`: `newScore` hợp lệ theo `isValidScore(newScore, maxScore)` (bằng điểm hiện tại vẫn được); cập nhật `Appeal` (`updateMany where status=OPEN` — hai người xử lý cùng lúc chỉ một thắng) + `Evaluation.score` trong 1 transaction, transaction khóa dòng điểm (`SELECT … FOR UPDATE`, cùng khóa với `PATCH /evaluations/:id`) và đọc lại `details` trước khi ghi `adjustment`. `reject`: `note` bắt buộc, không đổi điểm. Xử lý xong không mở lại được (`409 already_resolved`).
- **Khóa sửa (D-52, D-118):** dòng có đề nghị ở **bất kỳ trạng thái nào** (đang chờ, chấp nhận, từ chối) thì người chấm không tự sửa nữa (`403 appeal_locked`); GV nề nếp/Quản lý vẫn sửa (D-33).
- Xóa dòng điểm (Admin xóa, Hoàn tác, xóa Phòng/Khu vực, job lưu giữ) kéo theo đề nghị và xóa ảnh bằng chứng không còn tham chiếu.
- Thông báo: §5.9 (D-50).

### 5.6 Báo cáo

- Tuần chọn được = `reportWeeks(now)` = tuần trước ∪ các tuần T2–CN giao tháng hiện tại (VN), bỏ tuần chưa bắt đầu (D-58). Mở màn Báo cáo hiện sẵn tuần trước, `defaultReportWeek(now)` (D-62); không còn chọn được ⇒ tuần hiện tại.
- Điểm lớp trong tuần = Σ`score` các dòng `source ≠ REMINDER` có `createdAt ∈ [from,to)` với: tab CLASS `classId = lớp`; tab AREA `area.classId = lớp`; tab DORM `room.classId = lớp` (theo **gán hiện tại**). Điểm đã sửa qua khiếu nại tự có vì cập nhật vào dòng gốc. Phòng/khu vực giữ lớp cả năm học nên điểm cả tuần tính cho lớp đang gán lúc xem (D-63). Lớp đã xóa mềm không có trong báo cáo (D-06); phòng/khu vực chưa gán lớp không cộng cho lớp nào.
- Xếp hạng giảm dần theo tổng; bằng điểm → cùng hạng (1,1,3), thứ tự hiển thị theo tên lớp. Xếp theo **tổng điểm**, không quy đổi (D-59). Lớp chưa có điểm trong tuần vẫn hiện với 0 điểm, đứng cuối (D-60). `GET /reports/weekly` trả thêm `openAppeals` (số đề nghị `OPEN` trên dòng của tuần, trừ lớp đã xóa).
- Excel: sheet `Tổng hợp` (Hạng, Lớp, GVCN, Lớp học, Khu vực, Kí túc, Tổng) và `Chi tiết` (Thời gian, Loại, Đối tượng, Lớp, Tiêu chí, Điểm, Tối đa, Ghi chú, Người chấm, Nhắc nhở (Có/Không), Đã sửa qua xem lại (Có/Không)). Tên file `bao-cao-thi-dua-<yyyy-mm-dd>.xlsx`. Dòng 1 tiêu đề `Báo cáo thi đua tuần DD/MM/YYYY – DD/MM/YYYY`, dòng 2 tiêu đề cột, dữ liệu từ dòng 3, cố định 2 dòng đầu; `Chi tiết` có bộ lọc. Dòng Nhắc nhở: `Điểm`, `Tối đa` để trống, `Nhắc nhở` = `Có`. `Chi tiết` gồm mọi dòng của tuần (cả Nhắc nhở) trừ dòng thuộc lớp đã xóa; phòng/khu vực chưa gán lớp có cột `Lớp` trống; sắp theo tên lớp (trống cuối) rồi thời gian tăng dần. Tên file theo thứ Hai của tuần.
- **Tài khoản đã xóa (D-72):** thêm bước `deletedAccounts` vào `retentionSteps`: xóa hẳn `User` có `deletedAt < deletedAccountPurgeCutoff(now)` (00:00 VN cùng ngày lịch lùi 12 tháng, `account.ts`), kéo theo đề nghị xem lại, đơn ra ngoài, phiên… của chính người đó; dòng điểm người đó đã chấm **giữ** (tên người chấm là bản chụp). **Không** xóa HS đang ở ngoài. Trước mốc này Admin vẫn khôi phục được (D-05).
- **Lưu giữ (D-58):** job hằng ngày 00:30 VN (`croner`, `protect`) chạy danh sách bước `retentionSteps` theo thứ tự, **mỗi bước độc lập** (lỗi ⇒ log, bước sau vẫn chạy), với `cutoff = retentionCutoff(now)` (= 00:00 VN Thứ 2 của tuần sớm nhất chọn được, nên không bao giờ xóa tuần còn xem được): (1) `evaluations` — xóa `Evaluation` có `createdAt < cutoff` (kéo theo Appeal), rồi xóa ảnh chấm điểm & bằng chứng không còn tham chiếu; (2) `scoringBatches` — batch `createdAt < cutoff` không còn dòng nào; (3) `photoFolders` — `deletePrefix` các thư mục `evaluations/YYYY/MM`, `appeals/YYYY/MM` của 24 tháng lùi từ tháng thứ 2 trước tháng của mốc (lưới an toàn cho ảnh mồ côi); (4) `sessions` — `expiresAt ≤ now`; (5) `emailOtps` — `expiresAt < now − 1 ngày`; (6) `aiUsages` — `createdAt < now − 1 ngày`. Thêm bước `leaveRequests` vào cuối `retentionSteps`: xóa `LeaveRequest` có `createdAt < leaveRetentionCutoff(now)` (12 tháng — D-44), trừ lượt đang ở ngoài (D-44); và bước `announcements` ngay sau đó: xóa `Announcement` có `createdAt < announcementRetentionCutoff(now)` (3 tháng, kể cả bài ghim; lượt đọc xóa theo, D-68). Chạy tay: `pnpm --filter @sotd/api jobs:retention`.

### 5.7 Danh sách & Nhập Excel (theo từng màn — D-90)

- `delete-impact.evaluations` đếm số lượt chấm (batch khác nhau, gồm cả Nhắc nhở) của đối tượng; với Lớp: dòng tab Lớp học của lớp + dòng của phòng/khu vực đang gán lớp (giao diện hiện "<n> lần chấm điểm bị ảnh hưởng").
- Xóa Phòng/Khu vực/Lớp: UI gọi `delete-impact` rồi hiện cảnh báo với số liệu ("Xóa sẽ kéo theo N lượt chấm…"); chỉ xóa khi xác nhận.
- **Xóa Lớp (D-06):** xóa **mềm** — `Class.deletedAt = now`. Hộp xác nhận hiện số HS bị ảnh hưởng và nói rõ "các em sẽ không đăng nhập được và nhận email thông báo". Trong 1 transaction:
  - hủy mọi phiên của HS thuộc lớp;
  - KHÔNG sửa bản ghi HS, KHÔNG xóa điểm: lớp đã xóa bị ẩn khỏi danh sách lớp, form đăng ký, đối tượng chấm tab Lớp học và Báo cáo; Phòng/Khu vực giữ nguyên gán lớp;
  - sau khi commit: gửi email cho mọi HS của lớp có `deletedAt = null` (kể cả `PENDING`/`REJECTED`/`UNVERIFIED`; HS đã tự xóa tài khoản thì không gửi), tiêu đề `Lớp <tên> đã bị xóa khỏi Sổ Thi Đua`, nội dung: tài khoản tạm thời không đăng nhập được; muốn sử dụng lại, liên hệ quản trị để mở lại lớp.
- **Chặn đăng nhập:** HS có `classId` trỏ tới lớp đã xóa ⇒ `POST /auth/login` và mọi request có phiên trả `403 class_deleted` ("Lớp <tên> đã bị xóa. Vui lòng liên hệ quản trị để mở lại lớp."). GVCN của lớp đã xóa mất quyền GVCN với lớp đó.
- **Mở lại lớp:** `POST /classes/:id/restore` ⇒ `deletedAt = null`; HS đăng nhập lại bình thường, điểm cũ (nếu chưa bị job lưu giữ dọn) hiện lại; gửi email `Lớp <tên> đã được mở lại`. Tên trùng với lớp đang hoạt động ⇒ `409 class_name_taken`.
- Xóa Tiêu chí: xóa hẳn; dòng điểm cũ giữ nguyên nhờ bản chụp `criterionName/maxScore`.
- File mẫu Excel 3 sheet: `Lop` (Tên lớp, Email GVCN) · `Phong` (Tên phòng, Loại: Kí túc/Chức năng, Lớp, Chấm: Có/Không) · `KhuVuc` (Tên khu vực, Lớp); nay đối tượng chấm nhập theo từng Nội dung chấm (D-92). Hồ sơ học sinh nhập theo lớp, khớp email (D-106). Upsert theo tên (không phân biệt hoa thường). Preview trả `{create, update, warnings, errors}` (`ImportPreviewDto`; `errors`/`warnings` dạng `{sheet,row,message}`); commit chạy trong 1 transaction, chỉ khi `errors` rỗng, còn bất kỳ lỗi nào ⇒ từ chối và không ghi gì.
  - `Email GVCN` trống cho lớp đã có ⇒ preview **cảnh báo** từng dòng và giữ GVCN hiện tại; web bắt tick xác nhận mới bật nút Nhập, commit cần `acknowledgeWarnings=true` (nếu không ⇒ `409 warnings_unacknowledged`).

### 5.8 Học vụ

Phạm vi (D-35): **Lịch** (chỉ xem), **Ra ngoài**, **Thông báo**. Tài liệu, Bài tập, Giao việc, Đề AI đã bỏ; điểm danh theo tiết/buổi Tối, mở khóa, đề nghị xem xét lại điểm danh và giờ học đã bỏ (D-36, D-45).

- **Lịch (D-45, D-66):** 6 thứ (T2–T7) × Sáng 5 tiết + Chiều 4 tiết = tối đa 54 ô mỗi lớp; mỗi ô ghi `Môn` hoặc `Môn - <họ tên hoặc email GV>` (GV lưu `teacherId` + chụp `teacherName`; có thể để trống GV). Chỉ Admin sửa, bằng lưới trong app; GV/HS chỉ xem. Quy tắc dán (Ctrl+V vùng ô từ Excel/Google Sheets): bỏ một dòng trống cuối, chấp nhận `\r\n`/`\n`, ô có ngoặc kép kiểu Excel, `trim` + gộp khoảng trắng; vùng dán đặt góc trên-trái tại ô đang chọn, ô vượt lưới bị bỏ qua và báo số ô; ô dán rỗng ⇒ xóa ô. GV khớp theo email (có `@`) hoặc họ tên (`foldVi`); không khớp hoặc trùng tên ⇒ lỗi tại ô, còn lỗi thì không `Lưu`. `Lưu` gửi cả lưới, server thay toàn bộ lịch của lớp trong một transaction (khóa theo lớp). Danh sách GV chọn: `role ∈ {TEACHER, PRINCIPAL, VICE_PRINCIPAL}`, `ACTIVE`, chưa xóa/khóa. Không nhập/xuất file Excel. Chỉ để xem: không có giờ học, không gắn quyền gì cho GV của ô.

- **Ra ngoài — điểm danh ra khỏi trường (D-36..D-44):** HS nội trú muốn ra khỏi trường cần **đơn xin ra ngoài** được duyệt; Bảo vệ xác nhận ở cổng. Một bảng `LeaveRequest` chứa cả đơn lẫn lượt ra/về thật.
  - **Trạng thái hiển thị** (hàm thuần `leaveState(r, now)` ở shared, §6) — suy ra từ `status`, `outAt`, `returnedAt`, `plannedReturnAt`:

    | `state`         | Điều kiện                                                                                   | Nhãn                     |
    | --------------- | ------------------------------------------------------------------------------------------- | ------------------------ |
    | `PENDING`       | `status=PENDING`                                                                            | Chờ duyệt                |
    | `REJECTED`      | `status=REJECTED`                                                                           | Bị từ chối               |
    | `CANCELLED`     | `status=CANCELLED`                                                                          | Đã hủy                   |
    | `APPROVED`      | `status=APPROVED`, chưa ra, `now < plannedReturnAt`                                         | Đã duyệt — chưa ra       |
    | `EXPIRED`       | `status=APPROVED` chưa ra **hoặc** `status=PENDING`, `now ≥ plannedReturnAt`                | Hết hạn (không ra)       |
    | `OUT`           | đã ra, chưa về, `now ≤ plannedReturnAt + LEAVE_OVERDUE_GRACE_MS`                            | Đang ở ngoài             |
    | `OVERDUE`       | đã ra, chưa về, `now > plannedReturnAt + LEAVE_OVERDUE_GRACE_MS` (ân hạn **30 phút**, D-42) | **Quá giờ chưa về** (đỏ) |
    | `RETURNED`      | đã về, `returnedAt ≤ plannedReturnAt`                                                       | Đã về                    |
    | `RETURNED_LATE` | đã về, `returnedAt > plannedReturnAt`                                                       | Về muộn X phút           |

    `lateMinutes = ⌈(returnedAt − plannedReturnAt) / 60 000⌉` nếu dương, ngược lại 0 (D-42) — tính từ giờ về dự kiến, không trừ ân hạn (về muộn 10 phút vẫn ghi "Về muộn 10 phút" dù chưa từng hiện Quá giờ). Bản ghi `isAdHoc` luôn kèm nhãn **"Không có đơn"** (và "Chờ GVCN xác nhận" khi chưa có `acknowledgedAt`). Danh sách luôn sắp `OVERDUE` lên đầu (`compareLeaveForList`).

  - **Tạo đơn (D-37):** `{studentId?, reason, plannedOutAt, plannedReturnAt}`.
    - HS (`requestLeave`) tạo cho chính mình (bỏ `studentId` hoặc `studentId = me`).
    - Lớp trưởng (`requestLeaveForClassmates`) tạo cho HS `ACTIVE`, chưa xóa, cùng lớp mình (`Class.monitorId = me`); HS lớp khác ⇒ `403 student_not_in_scope`.
    - GVCN (`approveLeave`) cho HS lớp CN; Admin cho mọi HS `ACTIVE`. Đơn do người có quyền duyệt HS đó tạo ⇒ lưu `APPROVED` ngay với `decidedById/decidedAt` = người tạo.
    - Giờ hợp lệ (`validateLeaveTimes`, hằng số ở shared, mặc định đổi được): `plannedReturnAt > plannedOutAt`; `plannedOutAt ≥ now − 60 phút` (`LEAVE_PAST_TOLERANCE_MS`); `plannedOutAt ≤ now + 30 ngày` (`LEAVE_MAX_ADVANCE_MS`); `plannedReturnAt − plannedOutAt ≤ 7 ngày` (`LEAVE_MAX_DURATION_MS`). Sai ⇒ `400 invalid_leave_times` + `details.reason`.
    - `reason` 1..500 ký tự sau `trim`. Mỗi HS tối đa **5** đơn đang mở (`PENDING` hoặc `APPROVED` chưa ra, đều chưa qua giờ về dự kiến) ⇒ quá ⇒ `409 too_many_open_leaves`.
    - `classId` = lớp hiện tại của HS (bản chụp); `createdByName` = tên người tạo. Không có sửa đơn — hủy rồi tạo lại.
  - **Duyệt / từ chối (D-38):** GVCN của `classId` hoặc Admin. Chỉ đơn `PENDING`; approve `{note?}`, reject `{note}` bắt buộc (1..500). Đơn đã qua `plannedReturnAt` không duyệt được (`409 leave_expired`) nhưng vẫn từ chối được. Ghi `decidedById/decidedByName/decidedAt/decisionNote`.
  - **Hủy (D-38):** người tạo hoặc HS của đơn khi `PENDING`; GVCN lớp đó / Admin khi `PENDING` hoặc `APPROVED` chưa ra (thu hồi). Ghi `cancelledById/cancelledAt`.
  - **Xác nhận ở cổng (D-40):** người có `confirmGate` — Bảo vệ (mọi HS), GVCN (HS lớp CN), Admin (mọi HS).
    - **Đã ra:** đơn `APPROVED`, chưa ra, `now ≥ plannedOutAt − 60 phút` (`LEAVE_EARLY_EXIT_MS`; sớm hơn ⇒ `409 leave_not_started`) và `now < plannedReturnAt` (không thì `409 leave_expired`); HS đang có lượt khác ở ngoài ⇒ `409 student_already_out` (index `leave_one_outside`). Ghi `outAt = now`, `outConfirmedById/Name`.
    - **Đã về:** lượt đã ra, chưa về (`409 not_out` / `already_returned`). Ghi `returnedAt = now` (GVCN/Admin được gửi `at` trong `[outAt, now]` khi Bảo vệ quên bấm), `returnConfirmedAt = now`, `returnConfirmedById/Name`.
    - **Hoàn tác (bấm nhầm):** chỉ chính người bấm, trong **5 phút** (`GATE_UNDO_MS`) kể từ lúc bấm: hoàn tác "Đã về" ⇒ xóa các trường về; hoàn tác "Đã ra" (khi chưa về) ⇒ xóa các trường ra, đơn trở lại "Đã duyệt — chưa ra"; với bản ghi Không có đơn ⇒ xóa hẳn bản ghi. Quá hạn ⇒ `403 undo_window_expired`.
  - **Ra ngoài không có đơn (D-41):** `POST /leave-requests/ad-hoc {studentId, reason, plannedReturnAt}` — người có `confirmGate` (GVCN chỉ HS lớp CN). Tạo bản ghi `isAdHoc=true`, `status=APPROVED`, không có người duyệt, `plannedOutAt = outAt = now`, `outConfirmedBy*` = người bấm; `plannedReturnAt` bắt buộc (UI mặc định now + 1 giờ; phải > now và ≤ now + 7 ngày). Báo GVCN lớp đó (lớp chưa có GVCN ⇒ mọi Admin-level). GVCN/Admin bấm **"Đã biết"** (`acknowledge`) để ghi `acknowledgedById/At`.
  - **Quá giờ chưa về (D-42):** job `leave-overdue` (croner **5 phút/lần**) tìm lượt `outAt != null`, `returnedAt = null`, `plannedReturnAt + 30 phút < now` (`LEAVE_OVERDUE_GRACE_MS = 1_800_000`), `overdueNotifiedAt = null` ⇒ Web Push tới GVCN của `classId` + mọi Admin-level đang active, rồi đặt `overdueNotifiedAt = now` (mỗi lượt chỉ báo 1 lần; hoàn tác "Đã về" không báo lại). Trước khi có Web Push trạng thái chỉ hiện trên màn hình.
  - **Ai xem được gì (D-43):** HS — đơn có `studentId = me`; Lớp trưởng — thêm đơn có `createdById = me`; GVCN — đơn có `classId` thuộc lớp CN; Admin — tất cả; Bảo vệ — chỉ màn cổng (`/leave-requests/gate`): đơn `APPROVED` chưa ra, còn hạn, có `plannedOutAt` trước khi hết ngày VN hôm nay (kể cả đơn nhiều ngày bắt đầu từ hôm trước, D-65) + mọi lượt đang ở ngoài; Bảo vệ thấy họ tên, lớp, giờ đi/về dự kiến, người duyệt, nhãn Không có đơn, **không** thấy `reason`/`decisionNote` (trừ bản ghi Không có đơn do chính mình tạo). GV thường không chủ nhiệm ⇒ `403`.
  - **Liên quan khác:** HS bị xóa mềm/đổi lớp — đơn cũ giữ `classId` cũ (lịch sử); lớp trưởng mất chức ⇒ mất `requestLeaveForClassmates` nhưng đơn đã tạo vẫn còn. Không gửi email cho Ra ngoài (chỉ Web Push + màn hình). Lưu giữ 12 tháng (D-44, §5.6). Hủy ngoài các trường hợp D-38 ⇒ `409 leave_not_cancellable`; hoàn tác khi chưa có gì hoàn tác ⇒ `409 nothing_to_undo`, hoàn tác "Đã ra" khi đã về ⇒ `409 already_returned`. HS đổi lớp/bị khóa/xóa/lớp bị xóa: đơn giữ `classId` cũ — GVCN lớp cũ vẫn xử lý và thấy ở cổng; lượt đang ở ngoài luôn hiện ở cổng và bấm Đã về được. Người nhận thông báo: `leave_decided` tới HS + người tạo trừ người thao tác; GVCN/Admin hủy ⇒ `REVOKED`; HS/người tạo tự hủy ⇒ không báo; đơn tự duyệt ⇒ HS nhận `APPROVED`; Lớp trưởng tạo ⇒ chỉ GVCN (không có GVCN ⇒ Admin) nhận. Bảo vệ không nhận thông báo Ra ngoài.

- **Thông báo:** phạm vi cả trường (`classId=null`) hoặc 1 lớp. Chỉ Admin đăng cả trường; mọi GV đăng cho một lớp bất kỳ (D-64). HS thấy cả trường + lớp mình; nhân sự thấy tất cả (D-15). Bảo vệ không dùng Thông báo (D-39). Sắp xếp: ghim trước, rồi `createdAt` giảm dần. Mở tab ⇒ `POST /announcements/read-all`. Mọi thông báo mới đều đẩy Web Push (D-67) tới: cả trường ⇒ mọi user `ACTIVE`, chưa xóa/khóa, không phải Bảo vệ; 1 lớp ⇒ HS `ACTIVE` của lớp + GVCN lớp; luôn trừ tác giả. Sửa thông báo không đẩy lại, giữ trạng thái đã đọc. Tự xóa sau 3 tháng kể từ `createdAt`, kể cả bài ghim (D-68).

### 5.9 Web Push

- VAPID (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`; sinh bằng `pnpm --filter @sotd/api push:keys`). Không đặt khóa ⇒ push tắt êm: API vẫn khởi động, `GET /push/vapid-public-key` → `{publicKey: null}`, `POST /push/subscriptions` ⇒ `503 push_disabled`.
- Bật ở **Tài khoản** và ngay ở **màn Chờ duyệt** (D-54 — guard `requireVerified`): xin quyền trình duyệt → đăng ký SW (`public/sw.js`, chỉ `push` + `notificationclick`) → `POST /push/subscriptions`. Mỗi người tối đa **10** thiết bị (đăng ký thứ 11 xóa cái cũ nhất); endpoint được người khác đăng ký lại ⇒ chuyển chủ. **Đăng xuất gỡ subscription của thiết bị đó** trước khi xóa phiên (D-57).
- Gửi qua `Notifier` dùng chung **sau khi** transaction commit, song song (`TTL` 86 400 giây, `timeout` 10 000 ms); lỗi chỉ ghi log, không làm hỏng thao tác; người bị khóa/đã xóa không nhận.
- Sự kiện đẩy:
  - Tài khoản được duyệt/từ chối (tới người đó).
  - **Đề nghị xem lại mới** (D-50): tới mọi **GV phụ trách nề nếp** + **người chấm dòng đó** (nội dung riêng "Dòng bạn chấm có đề nghị xem lại"), trừ người gửi; **không** tới `ADMIN`/Hiệu trưởng/Phó HT.
  - **Đề nghị đã xử lý** (chấp nhận/từ chối): tới người gửi + GVCN + Lớp trưởng của lớp (`Appeal.classId`), trừ người xử lý.
  - **Đề nghị quá hạn** (D-56): tới mọi GV phụ trách nề nếp, một lần cho mỗi đề nghị (job `appeal-overdue` mỗi giờ).
  - Thông báo mới (tới người trong phạm vi, trừ tác giả; §5.8).
  - **Ra ngoài** (D-37..D-42): **đơn ra ngoài mới** chờ duyệt (tới GVCN lớp đó; lớp chưa có GVCN ⇒ mọi Admin-level); **đơn đã duyệt / bị từ chối / bị thu hồi** (tới HS + người tạo, trừ người thao tác; Lớp trưởng tạo ⇒ chỉ GVCN nhận đơn mới; đơn tự duyệt ⇒ HS nhận `APPROVED`; GVCN/Admin hủy ⇒ `REVOKED`); **quá giờ chưa về** (tới GVCN lớp đó + mọi Admin-level, 1 lần/lượt); **ra ngoài không có đơn** (tới GVCN lớp đó; lớp chưa có GVCN ⇒ mọi Admin-level).
  - Đã bỏ (D-35, D-36): việc mới được giao; yêu cầu điểm danh mới / đã xử lý.

### 5.11 Quyền riêng tư với học sinh (D-24, cập nhật D-93)

Hệ thống **không còn gửi dữ liệu tới AI** (D-93). Trang công khai `/quyen-rieng-tu` (không cần đăng nhập) nêu dữ liệu thu thập, mục đích, thời gian lưu (điểm: D-08; dữ liệu Ra ngoài: 12 tháng — D-44; Thông báo: 3 tháng — D-68; tài khoản đã xóa: 12 tháng — D-72) và việc tuân thủ quy định bảo vệ dữ liệu cá nhân của Việt Nam; link ở form đăng ký, trang Tài khoản và chân menu tài khoản (**Quyền riêng tư**). Mục **Liên hệ** hiện `PRIVACY_CONTACT` (D-74), chưa đặt ⇒ `Liên hệ quản trị viên nhà trường`. Ảnh chấm điểm chỉ lưu trong kho file của trường, đọc qua Signed URL.

### 5.10 Email gửi đi

- Chỉ 4 loại: **mã OTP** (đăng ký), **mã đặt lại mật khẩu** (D-69), **lớp bị xóa**, **lớp được mở lại** (tới HS của lớp). Gửi qua SMTP (D-19). Ra ngoài **không** gửi email (chỉ Web Push + màn hình).
- Email hàng loạt (xóa/mở lớp) gửi **sau khi** transaction commit, tuần tự, lỗi từng email chỉ ghi log — không làm hỏng thao tác của Admin.
- Subscription trả 404/410 → xóa. iOS chỉ nhận khi app được "Thêm vào Màn hình chính" (PWA, iOS ≥ 16.4).

---

## 6. Logic thuần trong `packages/shared` (đơn vị test chính)

| Hàm                                                                                                                                                                                                                                                  | File                       | Hợp đồng                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `normalizeEmail(s: string): string`                                                                                                                                                                                                                  | `account.ts`               | trim + lowercase                                                                                                                                                                                                  |
| `canResubmit(s: {rejectCount:number; lastRejectedAt: Date\|null}, now: Date): {allowed: boolean; retryAt?: Date}`                                                                                                                                    | `account.ts`               | §2.2                                                                                                                                                                                                              |
| `deletedAccountPurgeCutoff(now): Date`, `DELETED_ACCOUNT_RETENTION_MONTHS = 12`                                                                                                                                                                      | `account.ts`               | 00:00 VN cùng ngày lịch lùi 12 tháng (29/2 ⇒ ngày cuối tháng) — mốc xóa hẳn tài khoản đã xóa (D-72)                                                                                                               |
| `forgotPasswordSchema`, `resetPasswordSchema`, `changePasswordSchema`, `registerSchema` (có `acceptPrivacy`), `RegisterRequest`                                                                                                                      | `schemas/auth.ts`          | §5.1 (D-69, D-73)                                                                                                                                                                                                 |
| `AppInfoDto`, `PRIVACY_PATH`                                                                                                                                                                                                                         | `privacy.ts`               | trang Quyền riêng tư (§5.11)                                                                                                                                                                                      |
| `computeCapabilities(i): Capabilities`                                                                                                                                                                                                               | `permissions.ts`           | §2.3                                                                                                                                                                                                              |
| `criterionScore(maxScore, details)`, `rawDeduction(details)`                                                                                                                                                                                         | `deduction.ts`             | `score = max(0, max − Σ points×quantity − extra)`; `deduction = min(max, trừ thô)` (§5.2)                                                                                                                         |
| `isValidLevelPoints`, `isQuarter`, `schoolLevelOf(tên lớp)`                                                                                                                                                                                          | `deduction.ts`             | điểm trừ mức > 0, ≤ 100, bội số 0,25; khối THCS/THPT/OTHER (D-96)                                                                                                                                                 |
| `isValidScore(score: number, max: number): boolean`                                                                                                                                                                                                  | `scoring.ts`               | hữu hạn, `0 ≤ s ≤ max`, bội số 0,25 (điểm mới khi xem lại)                                                                                                                                                        |
| `isValidMaxScore(max: number): boolean`                                                                                                                                                                                                              | `deduction.ts`             | `0 < max ≤ 100`, `max*4` nguyên                                                                                                                                                                                   |
| `vnDayKey(d: Date): string`                                                                                                                                                                                                                          | `time.ts`                  | `YYYY-MM-DD` theo VN                                                                                                                                                                                              |
| `weekStartOf(dayKey: string): string`                                                                                                                                                                                                                | `time.ts`                  | Thứ 2 của tuần chứa ngày                                                                                                                                                                                          |
| `weekRangeUtc(weekStart: string): {from: Date; to: Date}`                                                                                                                                                                                            | `time.ts`                  | `[T2 00:00 VN, T2 sau 00:00 VN)`                                                                                                                                                                                  |
| `weeksOfMonth(now: Date): string[]`                                                                                                                                                                                                                  | `time.ts`                  | Thứ 2 của mọi tuần T2–CN có ít nhất 1 ngày thuộc tháng VN của `now`, tăng dần                                                                                                                                     |
| `reportWeeks(now: Date): string[]`                                                                                                                                                                                                                   | `time.ts`                  | §5.6 (D-58): tuần trước ∪ `weeksOfMonth`, bỏ tuần chưa bắt đầu, tăng dần                                                                                                                                          |
| `addDays(dayKey, days)` · `dayKeyText(dayKey)` · `vnDateTimeText(d)`                                                                                                                                                                                 | `time.ts`                  | cộng ngày; `DD/MM/YYYY`; `HH:mm DD/MM/YYYY` giờ VN                                                                                                                                                                |
| `rankClasses(rows)` · `defaultReportWeek(now)`                                                                                                                                                                                                       | `report.ts`                | §5.6: xếp hạng 1,1,3 theo tổng, đồng điểm theo tên lớp (`localeCompare` `vi` numeric); tuần mở sẵn = tuần trước (D-62)                                                                                            |
| `retentionCutoff(now: Date): Date`                                                                                                                                                                                                                   | `time.ts`                  | §5.6 (D-58): `weekRangeUtc(reportWeeks(now)[0]).from`                                                                                                                                                             |
| `appealWindowEnd(scoredAt: Date): Date` · `isAppealWindowOpen(scoredAt: Date, now: Date): boolean`                                                                                                                                                   | `appeal.ts`                | §5.5 (D-51) — `weekRangeUtc(weekStartOf(vnDayKey(scoredAt))).to`; mở khi `now <` mốc đó                                                                                                                           |
| `isAppealOverdue(a: {status, createdAt}, now: Date): boolean`                                                                                                                                                                                        | `appeal.ts`                | `status=OPEN && now − createdAt > 48h` (`APPEAL_OVERDUE_MS`, D-56)                                                                                                                                                |
| `appealSubmitterKind(actor: {role, homeroomClassIds, monitorClassId}, ownerClassId: string\|null): 'HOMEROOM'\|'MONITOR'\|null`                                                                                                                      | `appeal.ts`                | §5.5 (D-47) — GV chủ nhiệm lớp đó ⇒ `HOMEROOM`; HS là lớp trưởng lớp đó ⇒ `MONITOR`                                                                                                                               |
| `appealBlockOf(e: {source, score, maxScore, createdAt}, latest: {status}\|null, now: Date): AppealBlock\|null`                                                                                                                                       | `appeal.ts`                | thứ tự `reminder` → `full_score` → `pending` → `reviewed` → `window_closed`; nhãn `APPEAL_BLOCK_LABEL`                                                                                                            |
| `appealPendingMessage(kind, createdAt: Date): string`                                                                                                                                                                                                | `appeal.ts`                | "Dòng này đã có đề nghị, do <Lớp trưởng\|GVCN> gửi lúc HH:mm" (giờ VN)                                                                                                                                            |
| `buildPushMessage(e: PushEvent): PushMessage`                                                                                                                                                                                                        | `push.ts`                  | §5.9 — `{title, body, url, tag}` theo từng sự kiện; `body` > 180 ký tự cắt còn 179 + `…`                                                                                                                          |
| `leaveState(r: LeaveLike, now: Date): LeaveState`                                                                                                                                                                                                    | `leave.ts`                 | §5.8 — `LeaveLike = {status, isAdHoc, plannedOutAt, plannedReturnAt, outAt, returnedAt}`; `LeaveState = 'PENDING'\|'REJECTED'\|'CANCELLED'\|'APPROVED'\|'EXPIRED'\|'OUT'\|'OVERDUE'\|'RETURNED'\|'RETURNED_LATE'` |
| `lateMinutes(plannedReturnAt: Date, at: Date): number`                                                                                                                                                                                               | `leave.ts`                 | `max(0, ⌈(at − plannedReturnAt)/60 000⌉)` — dùng cho "Về muộn X phút" và "Quá giờ X phút"                                                                                                                         |
| `validateLeaveTimes(t: {plannedOutAt: Date; plannedReturnAt: Date}, now: Date): {ok: true} \| {ok: false; reason: 'return_before_out'\|'out_in_past'\|'out_too_far'\|'too_long'}`                                                                    | `leave.ts`                 | §5.8 (D-37)                                                                                                                                                                                                       |
| `canConfirmOut(r: LeaveLike, now: Date): {ok: true} \| {ok: false; code: 'leave_not_approved'\|'leave_not_started'\|'leave_expired'}`                                                                                                                | `leave.ts`                 | §5.8 (D-40)                                                                                                                                                                                                       |
| `isUndoAllowed(pressedAt: Date, now: Date): boolean`                                                                                                                                                                                                 | `leave.ts`                 | `now − pressedAt ≤ GATE_UNDO_MS` (5 phút)                                                                                                                                                                         |
| `compareLeaveForList(a, b, now): number`                                                                                                                                                                                                             | `leave.ts`                 | thứ tự: `OVERDUE` (quá lâu nhất trước) → `OUT` (giờ về sớm nhất trước) → `PENDING` → `APPROVED` (giờ đi sớm nhất trước) → còn lại theo `createdAt` giảm dần                                                       |
| `isLeaveOpen(r, now)`, `leaveMinutes(r, now)`, `formatLeaveState(state, minutes)`, `leaveStateText(r, now)`, `LEAVE_TIME_ERROR_LABEL`                                                                                                                | `leave.ts`                 | đơn đang mở (không tính `EXPIRED`); phút về muộn/quá giờ; nhãn hiển thị                                                                                                                                           |
| `vnMonthsBackCutoff(now, months)`, `isDayKey`                                                                                                                                                                                                        | `time.ts`                  | 00:00 VN của ngày lịch lùi `months` tháng (ngày 31 ⇒ ngày cuối tháng); kiểm khóa ngày `YYYY-MM-DD`                                                                                                                |
| `announcementRetentionCutoff(now)`, `ANNOUNCEMENT_RETENTION_MONTHS = 3`                                                                                                                                                                              | `schemas/announcements.ts` | mốc xóa Thông báo (D-68)                                                                                                                                                                                          |
| `parseClipboardTable`, `pasteIntoGrid`, `parseCellText`, `formatCellText`, `slotsToGrid`, `gridToSlots`                                                                                                                                              | `timetable-grid.ts`        | lưới Lịch thuần (D-66)                                                                                                                                                                                            |
| `leaveRetentionCutoff(now: Date): Date`                                                                                                                                                                                                              | `leave.ts`                 | 00:00 VN của cùng ngày, lùi `LEAVE_RETENTION_MONTHS` (12) tháng (D-44)                                                                                                                                            |
| `LEAVE_STATE_LABEL`, hằng số `LEAVE_MAX_DURATION_MS` (7 ngày), `LEAVE_MAX_ADVANCE_MS` (30 ngày), `LEAVE_PAST_TOLERANCE_MS` (60 phút), `LEAVE_EARLY_EXIT_MS` (60 phút), `GATE_UNDO_MS` (5 phút), `MAX_OPEN_LEAVES` (5), `LEAVE_RETENTION_MONTHS` (12) | `leave.ts`                 | §5.8                                                                                                                                                                                                              |

Đã bỏ (D-35, D-36, D-45): `defaultDaySession`, `currentPeriod` (`time.ts`), `gradeQuiz`, `normalizeShortAnswer` (`quiz.ts`) và mục §6.7 Đề AI.

---

## 7. Giao diện (antd) — responsive

- **Breakpoint** (antd `Grid.useBreakpoint`): Mobile `< md (768)`, Tablet `md..lg (768–991)`, Desktop `≥ lg (992)`.
- **Khung:** Desktop — `Layout.Sider` mở rộng; Tablet — `Sider` thu gọn (icon); Mobile — `Header` gọn + thanh tab dưới cố định (tối đa 5 mục, mục thứ 5 "Thêm" mở `Drawer` chứa phần còn lại).
- **Bảng:** component `ResponsiveList` — `Table` ở ≥ md, `List` thẻ (Card) ở < md. **Modal** dữ liệu dài → `Drawer` toàn màn ở mobile.
- **Mọi chức năng có trên cả 3 thiết bị** (kể cả chấm điểm trên Desktop: `Upload` chọn file thay camera; mobile có `capture="environment"`).
- Theme: `ConfigProvider` locale `vi_VN`, `dayjs` locale `vi`, màu chủ đạo đỏ cờ (`colorPrimary: '#c8102e'`).

| Màn                                            | Thành phần antd chính                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đăng nhập / Đăng ký / Xác nhận email           | `Form`, `Input.Password`, `Radio.Group` (vai trò), `Select` (lớp, chỉ khi HS), `Checkbox` "Tôi đã đọc và đồng ý với Chính sách quyền riêng tư" (bắt buộc, link `/quyen-rieng-tu` — D-73), `Input.OTP` (6 ô), nút "Gửi lại mã (60s)"; Đăng nhập có link `Quên mật khẩu?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Quên mật khẩu (`/quen-mat-khau`)               | 2 bước: nhập email → `Input.OTP` + mật khẩu mới; xong ⇒ về Đăng nhập (D-69)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Chờ duyệt                                      | `Result`/`Card`, `Tag` trạng thái, `Collapse` sửa họ tên, `Button` Gửi duyệt lại (đếm ngược khi khóa), bật thông báo thiết bị (`PushToggle` — D-54, ẩn khi tài khoản đã xóa), Đăng xuất                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Chấm điểm                                      | `Segmented` theo **Nội dung chấm** (`?tab=<categoryId>`), `Input.Search`, `List` đối tượng + `Tag` số lượt hôm nay/"chưa"; `Drawer` **phiếu trừ điểm**: nút **Xem tiêu chí** (`CriteriaSheet`: bảng TT/Tiêu chí/Điểm tối đa/Nội dung vi phạm/Mức trừ, in được), mỗi tiêu chí một khối "đã trừ X / max" với từng mức có `InputNumber` −/+ (0..99) và dòng **Phát sinh** (0,25..10 + lý do), chân drawer **Tổng trừ**, `PhotoPicker` 1..3 ảnh (bắt buộc khi có trừ), nút **Lưu phiếu** / **Không vi phạm – Lưu**, **Nhắc nhở**, Bỏ qua chấm (`Popconfirm`); `UndoBar` (10 giây, Hoàn tác); Lịch sử: `DatePicker picker="week"` + lọc Nội dung. Số điểm/xếp hạng dùng `AnimatedNumber`/`StaggerRows` (GSAP tải chậm, tôn trọng `prefers-reduced-motion`, D-98) |
| Kết quả                                        | HS/Cờ đỏ/Lớp trưởng: lớp mình; GVCN: lớp CN (`Select` lớp khi chủ nhiệm nhiều lớp). `WeekPicker` + `Tabs` 4 tab; `ResponsiveList` dòng điểm (`Tag` Nhắc nhở, Đã sửa qua xem lại, trạng thái đề nghị; cột Người chấm chỉ khi người xem là GV — D-53); `Drawer` chi tiết: ảnh, đề nghị của dòng (người gửi "GVCN"/"Lớp trưởng" — kèm tên với GV, lý do, ảnh bằng chứng, kết quả, người xử lý với GV), nút **Rút đề nghị** (người gửi / GVCN). **Lớp trưởng, GVCN:** form gửi đề nghị (lý do + 1 ảnh) hoặc `Alert` lý do không gửi được ("Dòng này đã có đề nghị, do … gửi lúc HH:mm", hết tuần chấm, Nhắc nhở, điểm tối đa, đã được xem lại). HS thường, Cờ đỏ: không có nút gửi                                                                              |
| Xem lại                                        | GV phụ trách nề nếp, `ADMIN`: `Tabs` Đang mở (`Badge`) / Đã xử lý; `Tag` đỏ `Quá hạn` (cũ nhất trên cùng); cột lớp, người gửi (tên + GVCN/Lớp trưởng); chi tiết: ảnh gốc + bằng chứng, `InputNumber` điểm mới, ghi chú, Chấp nhận/Từ chối. Hiệu trưởng/Phó HT: cùng màn, chỉ xem (`Alert`, không có nút)                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Quản lý tài khoản                              | `Tabs`: Duyệt tài khoản · Danh sách tài khoản (D-99). Nút **Nhập Excel** từng màn: tải mẫu → `Upload` → xem trước → Nhập — D-90. Nhóm Quản lý nề nếp: Cờ đỏ (`Select showSearch` HS + `Switch`) · GV nề nếp (`Select showSearch` GV + `Switch` "Phụ trách nề nếp"; `Alert` cảnh báo khi chưa có GV phụ trách nề nếp — D-49) · Danh sách tài khoản (đổi vai trò có thêm **Bảo vệ**, bộ lọc vai trò có Bảo vệ — D-39; nút **Đặt lại mật khẩu** hiện mật khẩu tạm một lần — D-69)                                                                                                                                                                                                                                                                              |
| Lớp                                            | CRUD, `Select` GVCN, cột sĩ số, `Modal.confirm` cảnh báo với số liệu impact; bộ lọc "Lớp đã xóa" + nút Mở lại lớp                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Báo cáo                                        | `Select` tuần (tuần trước + các tuần giao tháng; mở sẵn tuần trước), bảng xếp hạng, nút Xuất Excel                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Học vụ                                         | `Tabs` theo quyền — Lịch · Ra ngoài · Thông báo (mobile: `Segmented`). **Lịch:** `Select` lớp (HS cố định lớp mình), lưới 6×(5+4) ô "Môn — GV" (mobile: chọn Thứ rồi danh sách tiết); Admin bấm `Sửa lịch` (màn ≥ md) ⇒ lưới kiểu bảng tính: chọn ô, gõ/sửa, Delete xóa, Ctrl+V dán vùng ô từ Excel/Google Sheets, ô lỗi viền đỏ, `Lưu`/`Hủy`; GV/HS chỉ xem. **Thông báo:** `Badge` chưa đọc, ghim, ưu tiên màu; GV/Admin có nút Tạo (phạm vi: 1 lớp; "Cả trường" chỉ Admin)                                                                                                                                                                                                                                                                               |
| Ra ngoài — HS / Cờ đỏ                          | `List` "Đơn của tôi" (`Tag` trạng thái theo `LEAVE_STATE_LABEL`; Quá giờ chưa về đỏ, đứng đầu; "Về muộn X phút" cam); nút **Xin ra ngoài** → `Drawer` (mobile toàn màn): Lý do (`Input.TextArea` ≤ 500), Giờ đi + Giờ về dự kiến (`DatePicker showTime`, bước 5 phút, kiểm `validateLeaveTimes` ngay trên form); nút Hủy (`Popconfirm`) khi Chờ duyệt                                                                                                                                                                                                                                                                                                                                                                                                       |
| Ra ngoài — Lớp trưởng                          | Như HS; form có `Select` "Cho" (mặc định "Bản thân", danh sách bạn cùng lớp từ `/leave-requests/students`); `Segmented` "Đơn của tôi / Đơn tôi tạo"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Ra ngoài — GVCN / Admin                        | `Segmented`: **Chờ duyệt** (`Badge` số) · **Đang ở ngoài** (Quá giờ chưa về đỏ trên cùng, "Quá giờ X phút") · **Cổng** (giống màn Bảo vệ, chỉ lớp CN với GVCN) · **Lịch sử** (lọc ngày, trạng thái, `Select` lớp với Admin). Mỗi dòng: HS, lớp, lý do, giờ đi/về dự kiến & thật, người tạo/duyệt/bấm cổng; nút Duyệt / Từ chối (`Modal` ghi chú bắt buộc) / Thu hồi / Đã về (có thể chọn giờ thật) / **Đã biết** (bản ghi `Tag` "Không có đơn"); nút **Tạo đơn cho HS** (`Select showSearch` HS)                                                                                                                                                                                                                                                            |
| Ra ngoài — Bảo vệ (màn cổng, **mobile-first**) | Một màn duy nhất, dùng một tay: ô tìm kiếm lớn (tên HS / lớp) cố định trên cùng; nhóm **Quá giờ chưa về** (thẻ viền đỏ) → **Đang ở ngoài** (nút lớn **Đã về**) → **Được phép ra hôm nay** (nút lớn **Đã ra**; đơn chưa tới giờ hiện mờ kèm giờ được ra); mỗi thẻ: họ tên (chữ lớn), lớp, giờ đi/về dự kiến, người duyệt, `Tag` "Không có đơn"; nút nổi **Ra ngoài không có đơn** → `Drawer` toàn màn: tìm HS, lý do, giờ về dự kiến (mặc định +1 giờ). Nút cao ≥ 48 px, chữ ≥ 16 px; sau mỗi lần bấm hiện `UndoBar` 10 giây (API cho hoàn tác trong 5 phút); tự làm mới 30 giây/lần và khi quay lại tab (TanStack Query `refetchInterval` + `refetchOnWindowFocus`). Không hiện lý do đơn (D-43)                                                            |
| Tài khoản                                      | Menu icon người ở góc phải thanh trên (D-91): Xem thông tin cá nhân, Thay đổi thông tin cá nhân (họ tên, thông báo đẩy), **Đổi mật khẩu**, Xóa tài khoản (`Modal` nhập mật khẩu), Đăng xuất; chân menu link **Quyền riêng tư**. Không còn Đổi lớp (D-88)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

**Khuôn màn danh sách (D-84, D-85, D-87):** mọi màn danh sách dùng `SearchPanel` (`Điều kiện tìm kiếm`, nút **Nhập lại** / **Tìm kiếm**, bộ lọc chỉ áp dụng khi bấm; thu gọn mặc định trên điện thoại) + `ResultPanel` (`Kết quả tìm kiếm`, nút **Thêm mới** / **Xuất Excel**) + `DataTable` (cột STT, cột Thao tác bằng biểu tượng có `aria-label`, phân trang `Tổng số dòng N`, 10/15/20/50 dòng, mặc định 15, ô nhảy trang) + `FormModal` cho Thêm/Sửa. Màn rộng ≥ 992 px: thân bảng `.ant-table-body` cuộn riêng, tiêu đề dính; 768–991 px: bảng cuộn ngang, cột STT/Thao tác ghim; < 768 px: **thẻ** (`Card`) + cùng phân trang. Bộ lọc nằm trên URL (`useTableState`).

**Endpoint mới:** các endpoint danh sách nhận `page`, `pageSize` và bộ lọc, trả `{ items, total }`; mỗi màn có `GET …/export` (đúng bộ lọc đang áp dụng, tối đa 10.000 dòng, `export_too_large` nếu quá): `/admin/users/export`, `/approvals/users/export`, `/classes/list/export`, `/scoring-categories/export` (xem route thực tế), `/admin/students/red-flags/export`, `/admin/discipline-teachers/list/export`, `/announcements/export`, `/discipline/scores/export` (Tổng kết → Chi tiết điểm), `/reports/weekly/export` (Xếp hạng tuần), cùng các export của Xem lại, Lịch sử chấm và Ra ngoài.

mọi danh sách/trang tải dữ liệu có đủ 3 trạng thái — đang tải (`Skeleton`), rỗng (câu riêng theo ngữ cảnh), lỗi (`Không tải được dữ liệu` + nút `Thử lại`); mất mạng ⇒ thanh vàng `Mất kết nối mạng — các thao tác chưa được lưu. Hãy thử lại khi có mạng.` và không xếp hàng gửi sau (D-71); mất phiên ở bất kỳ request nào ⇒ về Đăng nhập kèm thông điệp; link `Bỏ qua, tới nội dung chính` đầu trang.

---

## 8. Bảo mật & vận hành

- Không bao giờ trả `passwordHash`, `codeHash`, `tokenHash`; email người khác chỉ Admin thấy.
- Dữ liệu Ra ngoài là dữ liệu cá nhân của HS chưa đủ 18 tuổi: chỉ trả theo phạm vi §5.8; Bảo vệ nhận dữ liệu tối thiểu (không lý do, không email — D-43); lưu 12 tháng (D-44).
- `@fastify/helmet` — phản hồi API: CSP `default-src 'none'; frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin` (CSP cho trang web đặt ở reverse proxy). `TRUST_PROXY` (mặc định `false`; triển khai đặt `true`) quyết định `request.ip` dùng cho rate limit (§5.1). Mọi route ghi dữ liệu thiếu `X-App` ⇒ `403 csrf_header_missing`. CORS tắt (web và API cùng origin qua reverse proxy; dev dùng Vite proxy).
- Upload: kiểm tra MIME bằng magic bytes cho ảnh (JPEG/PNG/WebP); tên file slug hóa.
- Log: pino (mặc định Fastify), không log body chứa ảnh/mật khẩu/OTP.
- Biến môi trường (`apps/api/.env.example`): `DATABASE_URL`, `DATABASE_URL_TEST`, `APP_ORIGIN`, `SESSION_COOKIE_SECURE`, `OTP_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `STORAGE_DIR` (dev mặc định `./.data/files`), `FILE_URL_SECRET` (≥ 32 ký tự), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME`, `SEED_PRINCIPAL_EMAIL`, `SEED_PRINCIPAL_PASSWORD`, `SEED_PRINCIPAL_NAME`, `SEED_DEMO_CLASSES`.
- **Ràng buộc khi `NODE_ENV=production`:** `SESSION_COOKIE_SECURE=true`; có `SMTP_HOST`; `OTP_SECRET` và `FILE_URL_SECRET` ≥ 32 ký tự và không chứa `dev`/`test`/`change-me`; **không** có `MAIL_OUTBOX_DIR`; `db:seed-demo` từ chối chạy (D-75).
- Biến mới: `TRUST_PROXY`, `MAIL_OUTBOX_DIR` (chỉ e2e — ghi thư ra file để đọc mã OTP; bị từ chối ở production), `PRIVACY_CONTACT` (D-74), `SEED_DEMO_PASSWORD`, `E2E_DATABASE_URL` / `E2E_API_PORT` / `E2E_WEB_PORT` (e2e).
- **Tối thiểu hóa dữ liệu (HS chưa đủ 18 tuổi):** email người khác chỉ Admin thấy; HS không thấy email người khác; Bảo vệ không nhận lý do/ghi chú duyệt/email. **Hồ sơ học sinh** (CCCD, SĐT, ngày sinh, dân tộc) chỉ GVCN lớp đó, Admin-level và chính học sinh xem được (D-106).
- Job nền (`croner`) chạy trong tiến trình API — chỉ chạy **một** tiến trình API (nếu sau này chạy nhiều bản sao thì phải tách job ra).
- Triển khai (D-112..D-115): Docker Compose production (`docker-compose.prod.yml`: `postgres` 17, `api` Node, `web` = Caddy phục vụ static + reverse proxy `/api` + HTTPS Let's Encrypt tự gia hạn), kho file là volume gắn vào container `api`; sao lưu hằng đêm `pg_dump` + thư mục kho file (`deploy/backup.sh`, giữ 14 bản), cập nhật bằng `deploy/deploy.ps1` (xem `docs/DEPLOY.md`).

## 9. Chiến lược kiểm thử

- **shared:** Vitest thuần, phủ mọi hàm §6 (đây là nơi giá trị biên được ghim).
- **api:** Vitest + `app.inject()` trên **PostgreSQL thật** (`DATABASE_URL_TEST`, `migrate deploy` ở globalSetup, `TRUNCATE` giữa test, chạy tuần tự). Dịch vụ ngoài thay bằng fake inject qua `buildApp(deps)`: `FakeMailer`, `InMemoryStorage`, `FakeAiClient`, `FakePush`, `FixedClock`. `LocalDiskStorage` và route `/files` test với thư mục tạm (`fs.mkdtemp`).
- **web:** Vitest + Testing Library + MSW cho từng trang; mock `matchMedia` để test 3 breakpoint.
- **Đề nghị xem lại:** shared test `appeal.ts` ở mọi biên (dòng chấm CN 23:59:59 VN ⇒ hết hạn đúng T2 00:00 VN; dòng chấm T2 00:00 VN thuộc tuần mới; đúng 48 giờ chưa quá hạn, +1 ms quá hạn) và `computeCapabilities` theo từng vai trò. API test phạm vi gửi (Lớp trưởng/GVCN lớp mình ⇒ 201; HS thường, Cờ đỏ, GVCN/Lớp trưởng lớp khác, GV thường, Admin ⇒ 403), phạm vi xử lý (GV nề nếp, `ADMIN` ⇒ 200; Hiệu trưởng/Phó HT ⇒ 403 khi xử lý, 200 khi xem; `own_appeal`), index `appeal_one_open` (GVCN và Lớp trưởng gửi song song ⇒ 1 `201`, 1 `409 appeal_exists`, không còn ảnh mồ côi), hai người xử lý song song ⇒ 1 `200`, 1 `409 already_resolved`, người nhận thông báo đúng D-50 (`FakePush`), job `appeal-overdue` với `FixedClock` + `FakePush` (báo đúng 1 lần, chạy chồng vẫn 1 lần), cờ nề nếp (`not_active_teacher`, mất cờ khi đổi vai trò/xóa tài khoản).
- **Ra ngoài:** shared test `leave.ts` ở mọi biên thời gian (đúng giờ về dự kiến + 30 phút ⇒ vẫn `OUT`; + 30 phút 1 giây ⇒ `OVERDUE`; về muộn 1 giây ⇒ "Về muộn 1 phút"; ra sớm đúng 60 phút ⇒ được, 60 phút 1 giây ⇒ `leave_not_started`; hoàn tác 5 phút ⇒ được, 5 phút 1 giây ⇒ không). API test phạm vi từng vai trò (HS, Lớp trưởng, GVCN lớp khác, GV thường, Bảo vệ, Admin), index `leave_one_outside` (hai lượt "Đã ra" song song ⇒ 1 thành công, 1 `409 student_already_out`), job `leave-overdue` với `FixedClock` + `FakePush` (báo đúng 1 lần), Bảo vệ không nhận `reason`.
- **e2e:** gói workspace `e2e/` (`@sotd/e2e`, không có script `test` để `pnpm test` không chạy Playwright; chạy bằng `pnpm e2e`). DB riêng tên kết thúc `_e2e`; mỗi project một **làn** dữ liệu (`M`/`T`/`D`/`W`) do CLI `db:seed-e2e` dựng, chạy tuần tự; API + web thật (`vite build` + `vite preview`); mã OTP đọc từ `MAIL_OUTBOX_DIR`; `Quá giờ` giả lập bằng cách lùi các mốc giờ của đơn trong DB (không có đồng hồ giả trong code chạy thật). Thêm project `webkit-mobile` (WebKit giống iPhone, làn `W`, chỉ máy local — D-76) cho đăng nhập và màn cổng Bảo vệ. Có thẻ `@perf` (màn cổng ≤ 5 s ở Slow 4G), kiểm axe (không lỗi `critical`/`serious`), kiểm không tràn ngang ở 390 px. 3 project viewport: Mobile `390×844`, Tablet `820×1180`, Desktop `1440×900` — luồng: đăng ký→OTP→duyệt, chấm tay + hoàn tác, Lớp trưởng gửi đề nghị → GV phụ trách nề nếp xử lý, xuất báo cáo, **ra ngoài** (HS tạo đơn → GVCN duyệt → Bảo vệ bấm Đã ra trên Mobile → quá giờ hiện "Quá giờ chưa về" → Đã về ⇒ "Về muộn X phút"), **ra ngoài không có đơn** (Bảo vệ ghi nhận → GVCN "Đã biết").
- CI (GitHub Actions): service Postgres 17 → `pnpm install --frozen-lockfile` → `lint` → `typecheck` → `test` → kiểm ngân sách gói JS (tải đầu ≤ 350 KB gzip, mỗi chunk khác ≤ 150 KB gzip) → job `e2e` (chỉ Chromium, 3 viewport).
