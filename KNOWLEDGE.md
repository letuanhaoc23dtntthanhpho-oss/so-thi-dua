# KNOWLEDGE — Bản đồ tính năng Sổ Thi Đua & Học Vụ

Tài liệu tra cứu nhanh: **tính năng nào, nằm ở đâu trên web, ai dùng được, code ở file nào**.
Bản web đang chạy: https://quangninhedu.com (commit `54c33ef`, 11/12/2026).

> Trợ lý robot AI (D-123) dùng một tệp tri thức riêng: [`apps/api/knowledge/knowledge.md`](apps/api/knowledge/knowledge.md) (chủ web tự sửa; bảng "Điểm neo" phải khớp `packages/shared/src/guide-targets.ts`).

> Cách đọc đường dẫn: `/ne-nep/cham-diem` là địa chỉ gõ sau tên miền. Cột "Code" là đường dẫn tính từ gốc repo.
> API đều có tiền tố `/api/v1` (ví dụ `/api/v1/scoring/batches`).

---

## 1. Vai trò và quyền

### 1.1. Tám vai trò (`packages/shared/src/roles.ts`)

| Mã | Tên hiển thị | Ghi chú |
|---|---|---|
| `STUDENT` | Học sinh | Có thể kiêm **Lớp trưởng** (gán ở Quản lý lớp học) hoặc **Cờ đỏ** (gán ở Nhân sự chấm nề nếp) |
| `TEACHER` | Giáo viên | Có thể kiêm **GV phụ trách nề nếp** |
| `HOMEROOM_TEACHER` | Giáo viên chủ nhiệm (GVCN) | Có quyền theo lớp mình chủ nhiệm |
| `VICE_PRINCIPAL` | Phó hiệu trưởng | Nhóm quản lý cấp trường |
| `PRINCIPAL` | Hiệu trưởng | Nhóm quản lý cấp trường |
| `ADMIN` | Quản trị viên | Nhóm quản lý cấp trường, sửa được mọi điểm |
| `GUARD` | Bảo vệ | Chỉ thao tác ra/vào cổng |
| `STAFF` | Nhân viên | Kế toán, văn thư, y tế…: Thông báo, Thời khóa biểu, Đánh giá nhân sự (D-125) |

"Quản lý" trong tài liệu này = Quản trị viên, Hiệu trưởng, Phó hiệu trưởng.

### 1.2. Ma trận quyền (`packages/shared/src/permissions.ts` → `computeCapabilities`)

| Quyền (capability) | Ai có |
|---|---|
| `score` — chấm điểm nề nếp | Cờ đỏ, GV phụ trách nề nếp |
| `viewAppeals` — xem hàng đợi đề nghị xem lại | Cờ đỏ (chỉ xem), GV phụ trách nề nếp |
| `handleAppeals` — duyệt/từ chối đề nghị | GV phụ trách nề nếp |
| `submitAppeals` — gửi đề nghị xem lại | Lớp trưởng, GVCN |
| `viewDisciplineSummary` — xem Tổng kết | Mọi người trừ Bảo vệ (phạm vi lớp khác nhau, xem 4.3) |
| `editAnyScore` — sửa/xóa mọi dòng điểm | Quản trị viên, GV phụ trách nề nếp |
| `manageCriteria` — Nội dung chấm, tiêu chí | Quản lý, GV phụ trách nề nếp |
| `manageRedFlags` — gán Cờ đỏ | Quản lý, GV phụ trách nề nếp |
| `manageDisciplineTeachers` — gán GV nề nếp | Quản lý |
| `approveUsers` — duyệt tài khoản, Quản lý lớp học | GVCN (lớp mình), Quản lý |
| `manageOrg` — Danh sách tài khoản | Quản lý |
| `viewAcademics` — Thời khóa biểu, Thông báo | Mọi người trừ Bảo vệ |
| `manageAcademics` — sửa TKB, đăng thông báo | Giáo viên, GVCN, Quản lý |
| `viewLeave` — phần ra/vào trường | Học sinh, GVCN, Quản lý, Bảo vệ |
| `requestLeave` — xin ra ngoài | Học sinh (Lớp trưởng xin hộ được bạn cùng lớp) |
| `approveLeave` — duyệt đơn ra ngoài | GVCN, Quản lý |
| `confirmGate` — bấm Ra/Về ở cổng | Bảo vệ, GVCN, Quản lý |
| `viewStudentProfiles` — hồ sơ học sinh | Quản lý, GVCN (lớp mình) |

Web chỉ dùng capability để ẩn/hiện; API luôn kiểm lại quyền và phạm vi lớp.

---

## 2. Bố cục chung

| Thành phần | Vị trí trên màn hình | Code |
|---|---|---|
| Menu trái (máy tính) / thanh dưới (điện thoại) | Hiện mục theo quyền; điện thoại có nút **Thêm** cho mục dư | `apps/web/src/layouts/AppLayout.tsx`, `layouts/nav-items.tsx` |
| Breadcrumb "Trang chủ → nhóm → trang" | Đầu nội dung | `layouts/Breadcrumbs.tsx` |
| Menu **Tài khoản** (avatar góc phải) | Xem thông tin, Thay đổi thông tin, Đổi mật khẩu, Bật/tắt thông báo trên thiết bị, Xóa tài khoản, Đăng xuất | `layouts/UserMenu.tsx`, `components/PushToggle.tsx` |
| Băng "Mất kết nối mạng" | Đầu trang khi offline | `components/OfflineBanner.tsx` |
| Trang chủ `/` | Tự chuyển đến mục đầu tiên trong menu của người dùng | `router.tsx` (`HomeRedirect`) |
| Bảng dữ liệu chung | Ô tìm kiếm, lọc, phân trang, **Xuất Excel**, **Nhập Excel** | `components/table/*` |

Theme xanh nước biển – trắng (`#0369a1`): `apps/web/src/theme.ts`.

### 2.1. Menu chính (thứ tự hiển thị)

1. **Quản lý nề nếp** (nhóm, chỉ hiện các mục người dùng có quyền)
   - Chấm điểm — `/ne-nep/cham-diem`
   - Xem lại — `/ne-nep/xem-lai`
   - Tổng kết điểm nề nếp — `/ne-nep/tong-ket`
   - Nội dung chấm — `/ne-nep/noi-dung`
   - Quản lý nhân sự chấm nề nếp — `/ne-nep/nhan-su`
2. **Quản lý tài khoản** — `/quan-ly`
3. **Quản lý lớp học** — `/lop`
4. **Học vụ** — `/hoc-vu` (với Bảo vệ, mục này tên là "Quản lý học sinh ra/vào trường" và mở thẳng `/hoc-vu/ra-vao-truong`)

---

## 3. Trang công khai và đăng nhập

Ba trang Đăng nhập / Đăng ký / Quên mật khẩu dùng chung bố cục: ảnh nền bên phải, sóng xanh – trắng ở dưới, không logo và tên trường (`apps/web/src/layouts/AuthLayout.tsx`). Người đã đăng nhập vào các trang này sẽ bị chuyển vào app.

| Trang | Đường dẫn | Tính năng | Code web | API |
|---|---|---|---|---|
| Đăng nhập | `/dang-nhap` | Email + mật khẩu; nút **Tiếp tục với Google** nằm dưới nút Đăng nhập; báo lỗi Google qua `?loi=...` | `pages/auth/LoginPage.tsx`, `GoogleButton.tsx` | `POST /auth/login`, `GET /auth/google/start`, `/auth/google/callback`, `GET /auth/providers` |
| Đăng ký | `/dang-ky` | Nhập email → **Gửi mã** → nhập **Mã xác minh** 6 số → **Xác minh** (có **Gửi lại**, **Đổi email**) → họ tên, vai trò, lớp, mật khẩu → **Đăng ký**. Hoặc **Tiếp tục với Google** (không cần mật khẩu). Tài khoản tạo xong ở trạng thái Chờ duyệt | `pages/auth/RegisterPage.tsx`, `EmailVerifyField.tsx` | `POST /auth/signup/send-code`, `/auth/signup/verify-code`, `GET/DELETE /auth/signup/ticket`, `POST /auth/register`, `GET /public/classes` |
| Quên mật khẩu | `/quen-mat-khau` | Nhập email → nhận mã 6 số → đặt mật khẩu mới (**Gửi lại mã**). Tài khoản chỉ dùng Google chỉ nhận thư nhắc "đăng nhập bằng Google" | `pages/auth/ForgotPasswordPage.tsx` | `POST /auth/password/forgot`, `/auth/password/reset` |
| Chờ duyệt | `/cho-duyet` | Báo trạng thái Chờ duyệt / Bị từ chối / Đã xóa; **Sửa họ tên**, **Gửi duyệt lại**, bật thông báo để biết khi được duyệt | `pages/auth/PendingPage.tsx` | `PATCH /account`, `POST /account/resubmit` |
| Quyền riêng tư | `/quyen-rieng-tu` (hằng `PRIVACY_PATH`) | Dữ liệu thu thập, ai xem, giữ bao lâu, liên hệ | `pages/privacy/PrivacyPage.tsx`, `layouts/PublicLayout.tsx` | — |

Quy tắc đăng ký (D-122): mã hiệu lực 10 phút, sai tối đa 5 lần, gửi lại sau 60 giây, tối đa 5 mã/email/24 giờ; vé đăng ký 30 phút, dùng một lần. Google: email đã có tài khoản thì đăng nhập và tự liên kết; email đã thuộc tài khoản Google khác thì bị từ chối; mở trong Zalo/Facebook thì được hướng dẫn mở trình duyệt ngoài.

Code API: `apps/api/src/modules/auth/` (`auth.routes.ts`, `signup.service.ts`, `google.routes.ts`, `otp.service.ts`, `session.service.ts`).

---

## 4. Quản lý nề nếp

### 4.1. Chấm điểm — `/ne-nep/cham-diem`

Ai: Cờ đỏ, GV phụ trách nề nếp. Code: `apps/web/src/pages/discipline/scoring/`, API `apps/api/src/modules/scoring/`.

| Tab / thao tác | Đường dẫn | Mô tả |
|---|---|---|
| Tab **Chấm điểm** | `/ne-nep/cham-diem` | Chọn Nội dung chấm → danh sách đối tượng (phòng, khu vực, lớp) có ô **Tìm theo tên**, đánh dấu đối tượng **chưa** chấm → bấm vào để mở ngăn chấm |
| Ngăn chấm điểm | (ngăn kéo bên phải) | Mỗi tiêu chí chọn mức trừ hoặc **Phát sinh** (nhập điểm + lý do), **Nội dung nhắc nhở**, **Tổng trừ**; có điểm trừ thì **bắt buộc ít nhất 1 ảnh minh chứng**; nút **Lưu phiếu** hoặc **Không vi phạm – Lưu**. Có thanh **Hoàn tác** ngay sau khi lưu |
| Tab **Lịch sử** | `/ne-nep/cham-diem/lich-su` | Các dòng điểm mình đã chấm, lọc theo ngày, nội dung, lớp, đối tượng; **Xem**, **Sửa** (ghi chú, thay ảnh), **Xóa**; xuất Excel |

Quy tắc: người chấm chỉ sửa/xóa dòng của mình **trong 24 giờ** (`EDIT_WINDOW_MS`); quá hạn hoặc dòng đã sửa qua đề nghị xem lại thì chỉ Quản lý/GV nề nếp sửa được.

API: `GET /scoring/categories`, `GET /scoring/targets`, `POST /scoring/batches`, `POST /scoring/undo`, `GET /scoring/history(/export)`, `GET/PATCH/DELETE /evaluations/:id`. Ảnh lưu trong `STORAGE_DIR`, đọc qua `GET /files/*` (Signed URL).

### 4.2. Xem lại (đề nghị xem lại) — `/ne-nep/xem-lai`

Ai: GV phụ trách nề nếp (xử lý), Cờ đỏ (chỉ xem hàng đợi). Code: `pages/discipline/appeals/`, API `modules/appeals/`.

- Bảng đề nghị: Ngày gửi, **Hạn xử lý** (nhãn **Quá hạn**), Lớp, Nội dung, Đối tượng, Tiêu chí, Điểm, Người gửi, Lý do, Trạng thái.
- Lọc: Đang mở / Đã xử lý / Tất cả, nội dung chấm, lớp, khoảng ngày, người gửi/đối tượng, **Chỉ quá hạn**; xuất Excel.
- Ngăn chi tiết: ảnh dòng điểm và ảnh bằng chứng, điểm lúc gửi và điểm hiện tại; **Duyệt** (nhập **Điểm mới**) hoặc **Từ chối** (bắt buộc ghi chú). Người gửi không tự xử lý đề nghị của mình.
- Hạn xử lý: 48 giờ (`APPEAL_OVERDUE_MS`); job `appeal-overdue` chạy mỗi giờ để nhắc khi quá hạn.

API: `GET /appeals(/export)`, `GET /appeals/:id`, `POST /appeals/:id/accept`, `/reject`.

### 4.3. Tổng kết điểm nề nếp — `/ne-nep/tong-ket`

Ai: mọi người trừ Bảo vệ. Phạm vi: Quản lý, Cờ đỏ, GV nề nếp, Giáo viên thấy **toàn trường**; Học sinh thấy **lớp mình**; GVCN thấy **lớp chủ nhiệm** (`summaryScopeOf`). Code: `pages/discipline/summary/`, API `modules/reports/`, `modules/results/`.

| Tab | Đường dẫn | Tính năng |
|---|---|---|
| **Xếp hạng tuần** | `/ne-nep/tong-ket/xep-hang` | Chọn tuần (T2 00:00 → T2 sau), bảng Hạng – Lớp – Tổng trừ theo khối; xuất Excel báo cáo tuần |
| **Chi tiết điểm** | `/ne-nep/tong-ket/chi-tiet` | Mọi dòng điểm, lọc ngày/nội dung/lớp/đối tượng/người chấm/trạng thái đề nghị. Thao tác: **Xem**, **Đề nghị xem lại** (lý do + ảnh bằng chứng tùy chọn), **Rút đề nghị** (trước khi hết tuần chấm), **Sửa**, **Xóa** (người có quyền sửa điểm) |

API: `GET /reports/weeks`, `GET /reports/weekly(/export)`, `GET /discipline/scores(/export)`, `GET /discipline/scores/:id`, `POST /appeals`, `DELETE /appeals/:id`.

### 4.4. Nội dung chấm — `/ne-nep/noi-dung`

Ai: Quản lý, GV phụ trách nề nếp. Code: `pages/discipline/content/`, API `modules/scoring-config/`, `modules/criteria/`.

- Trang danh sách: Tên nội dung, **Kiểu đối tượng** (Theo lớp / Danh sách riêng), số đối tượng, số tiêu chí; **Thêm**, **Mở**, **Sửa**, **Xóa**; xuất Excel.
- Trang chi tiết `/ne-nep/noi-dung/:id`, hai tab:
  - **Đối tượng**: tên, lớp phụ trách, bật/tắt chấm điểm; thêm/sửa/xóa; **Nhập Excel đối tượng**.
  - **Tiêu chí**: tên, điểm tối đa, các **mức trừ** (mã, nội dung vi phạm, điểm trừ, đơn vị); điểm là bội số 0,25 trong (0, 100]; **Nhập Excel tiêu chí**.
- Bảng "Tiêu chí chấm điểm" để xem nhanh: `CriteriaSheet.tsx`.

API: `/scoring/categories*`, `/scoring/targets*`, `/criteria*`, `/import/:kind/*` (kind `doi-tuong-cham`, `tieu-chi`).

### 4.5. Quản lý nhân sự chấm nề nếp — `/ne-nep/nhan-su`

Code: `pages/discipline/staff/`, API `modules/students/`, `modules/discipline-teachers/`.

| Tab | Đường dẫn | Ai | Tính năng |
|---|---|---|---|
| **Cờ đỏ** | `/ne-nep/nhan-su/co-do` | Quản lý, GV nề nếp | Tìm học sinh theo tên/email để **Thêm học sinh Cờ đỏ**, **Bỏ Cờ đỏ**, lọc lớp, **Nhập Excel cờ đỏ**, xuất Excel |
| **GV phụ trách nề nếp** | `/ne-nep/nhan-su/gv-ne-nep` | Quản lý | **Thêm giáo viên phụ trách nề nếp**, **Bỏ phụ trách nề nếp**, nhập/xuất Excel; cảnh báo khi chưa có ai (đề nghị xem lại không có người xử lý) |

API: `/admin/students/red-flags*`, `PUT /admin/students/:id/red-flag`, `/admin/discipline-teachers*`.

---

## 5. Quản lý tài khoản — `/quan-ly`

Code: `apps/web/src/pages/manage/`, API `modules/approvals/`, `modules/admin-users/`.

| Tab | Đường dẫn | Ai | Tính năng |
|---|---|---|---|
| **Duyệt tài khoản** | `/quan-ly/duyet` | GVCN (học sinh lớp mình), Quản lý | Lọc Chờ duyệt / Bị từ chối; **Duyệt**, **Từ chối**; xuất Excel |
| **Danh sách tài khoản** | `/quan-ly/tai-khoan` | Quản lý | Lọc trạng thái (Chờ duyệt, Đang hoạt động, Bị từ chối, Bị khóa, Đã xóa), **Chỉ tài khoản Google**; **Sửa** vai trò/lớp, **Khóa**/**Mở khóa**, **Đặt lại mật khẩu** (hiện mật khẩu tạm), **Gỡ liên kết Google**, **Xóa**/**Khôi phục**; xuất Excel |

Lưu ý: tài khoản chỉ dùng Google không đặt lại mật khẩu được; muốn cứu hộ thì **Gỡ liên kết Google** rồi **Đặt lại mật khẩu**. Gỡ liên kết không chặn truy cập; muốn chặn thì **Khóa**.

API: `GET /approvals/users(/export)`, `POST /approvals/users/:id/approve|reject`, `GET /admin/users(/export)`, `PUT /admin/users/:id/role`, `POST /admin/users/:id/lock|unlock|reset-password|unlink-google|restore`, `DELETE /admin/users/:id`.

---

## 6. Quản lý lớp học — `/lop`

Ai: GVCN, Quản lý. Code: `apps/web/src/pages/classes/ClassesPage.tsx`, API `modules/classes/`, `modules/student-profiles/`.

- Bảng lớp: Tên lớp, GVCN, Lớp trưởng, Sĩ số, Trạng thái; lọc theo khối và trạng thái (Hoạt động / Đã xóa).
- Thao tác: **Thêm lớp**, **Sửa** (tên, GVCN, lớp trưởng), **Xóa** (có xem trước ảnh hưởng), **Mở lại lớp**, **Nhập Excel lớp**, xuất Excel.
- Nút **Học sinh**: danh sách học sinh của lớp, mở **hồ sơ học sinh** (giới tính, ngày sinh, dân tộc, CCCD 12 số, SĐT, SĐT phụ huynh), xuất Excel hồ sơ cả lớp.

API: `/classes*`, `PUT /classes/:id/homeroom`, `PUT /classes/:id/monitor`, `GET /classes/:id/delete-impact`, `GET/PUT /students/:id/profile`, `GET /classes/:id/students/export`, `GET /teachers`.

---

## 7. Học vụ — `/hoc-vu`

Code: `apps/web/src/pages/academics/` (danh sách tab ở `tabs.ts`).

### 7.1. Thời khóa biểu — `/hoc-vu/thoi-khoa-bieu`

Ai xem: mọi người trừ Bảo vệ; ai sửa: Quản lý (`isAdmin`: Quản trị, Hiệu trưởng, PHT), chỉ từ `md` trở lên (D-124).
- **Theo tuần**: nút "Tuần này (dd/mm) | Tuần sau (dd/mm)" cho mọi người; chỉ hai tuần này (giờ VN). Tuần chưa có lịch riêng của một lớp dùng lịch gần nhất trước đó. Lưới 10 hàng: sáng 5 tiết, chiều 5 tiết.
- **Sửa toàn trường** (`SchoolTimetableEditor.tsx`): bảng HTML như file `Mau_TKB.xlsx` — hàng 1: THỨ | TIẾT | tên lớp (gộp 2 cột), hàng 2: Sáng | Chiều; thân: Thứ 2..7 (gộp 5 hàng) × tiết 1..5; lớp theo khối 6→12; tiêu đề và 2 cột đầu cố định. Ô gõ `Môn` hoặc `Môn - GV` (gõ " - " ⇒ `AutoComplete` chọn GV, bỏ dấu), dán vùng từ Excel. Ô lỗi/GV trùng tiết (`findTeacherClashes`) tô đỏ + tooltip, nút Lưu tắt. Chỉ gửi các lớp đã đổi kèm `baseVersion`; 409 `timetable_conflict` ⇒ "Tải lại". Có thay đổi chưa lưu ⇒ hỏi khi chuyển tab/tuần/lớp và cảnh báo `beforeunload`.
- **Sửa từng lớp** (`TimetableGridEditor.tsx`): lưới 10 × 6 của một lớp; cùng cách nhập; trùng tiết kiểm tra với các lớp khác cùng tuần. Dữ liệu dùng chung với "Sửa toàn trường" (lưu xong làm mới truy vấn `['timetable']`).
- Hai trình sửa tải lười (`lazy`) để giữ gói chính dưới giới hạn 350 KB.
Code: `academics/timetable/`. API: `GET /timetable?week=`, `GET /timetable/school?week=`, `GET /timetable/teachers`, `PUT /timetable/school`, `PUT /timetable/classes/:classId`. Điểm neo: `timetable.week`, `timetable.school-tab`, `timetable.class-tab`, `timetable.save`.

### 7.2. Quản lý học sinh ra/vào trường — `/hoc-vu/ra-vao-truong`

Link cũ `/hoc-vu/ra-ngoai` tự chuyển sang link mới (D-120). Màn hình khác nhau theo vai trò (`academics/leave/LeaveTab.tsx`):

| Vai trò | Màn hình | Tính năng |
|---|---|---|
| Học sinh | `MyLeavesPanel.tsx` | **Xin ra ngoài** (lý do, giờ đi, giờ về); tab **Đơn của tôi** / **Đơn tôi tạo** (Lớp trưởng tạo hộ bạn); lọc trạng thái; **Hủy đơn** |
| GVCN, Quản lý | `ManageLeavesPanel.tsx` | Lọc Chờ duyệt / Đã duyệt / Đang ở ngoài / Đã kết thúc; **Duyệt**, **Từ chối** (có lý do), **Thu hồi**, **Đã về** (ghi giờ về), **Đã biết**; tạo đơn cho học sinh (tự duyệt); các tab **Đang ở ngoài**, **Thực tế ra/vào cổng**, **Lịch sử**; xuất Excel |
| Bảo vệ | `academics/gate/GatePanel.tsx` | Ba nhóm: **Quá giờ chưa về**, **Đang ở ngoài**, **Được phép ra hôm nay**; tìm học sinh/lớp; bấm **Ra** / **Về**; **Hoàn tác** trong 5 phút; **Ra ngoài không có đơn** (`AdHocDrawer.tsx`, giờ về mặc định +1 giờ) |

Quy tắc (`packages/shared/src/leave.ts`): đơn dài tối đa 7 ngày, xin trước tối đa 30 ngày, giờ đi lùi quá khứ tối đa 1 giờ, ra sớm hơn giờ đi tối đa 1 giờ, quá giờ về 30 phút thì tính "Quá giờ chưa về" (job `leave-overdue` gửi nhắc).

API: `/leave-requests*` (`POST` tạo, `/:id/approve|reject|cancel`, `/students`, `/export`), cổng: `GET /leave-requests/gate`, `POST /leave-requests/:id/out|return|undo|acknowledge`, `POST /leave-requests/ad-hoc`. Code API: `modules/leave/`.

### 7.3. Thông báo — `/hoc-vu/thong-bao`

Ai xem: mọi người trừ Bảo vệ; ai đăng: Giáo viên, GVCN, Quản lý. Bảng thông báo (nhãn **Mới**, phạm vi Cả trường / một lớp, người đăng, **Ghim**, **Quan trọng**); lọc; **Tạo thông báo** (tiêu đề, nội dung, phạm vi, tệp đính kèm kéo thả), **Sửa**, **Xóa**, đánh dấu đã đọc/đọc hết; xuất Excel. Mở một thông báo: nội dung tệp hiện sẵn bên dưới: ảnh, PDF (D-127), Word, Excel, PowerPoint (máy chủ chuyển sang PDF, mất vài giây sau khi đăng; D-128). Bảng Excel rộng thì cuộn ngang. Tệp không tạo được bản xem thì bấm **Tải về**.
Code: `academics/announcements/`. API: `/announcements*`, `POST /announcements/:id/attachments`, `POST /announcements/:id/read`, `/read-all`.

---

## 7b. Đánh giá nhân sự — `/danh-gia` (D-125, D-126)

Menu **Đánh giá nhân sự**: giáo viên, nhân viên, tổ trưởng, PHT, Hiệu trưởng; học sinh và khách không thấy, API trả 403. Tab theo quyền (`apps/web/src/pages/staff-eval/tabs.ts`):

| Tab | Đường dẫn | Ai | Việc |
|---|---|---|---|
| Phiếu của tôi | `/danh-gia/phieu-cua-toi` | Người có hồ sơ nhân sự | Tự chấm 10 tiêu chí + kết quả việc, nộp, rút lại, đề nghị thêm việc; sau khi duyệt xem 3 cột điểm |
| Tổ của tôi / Toàn trường | `/danh-gia/to-cua-toi` | Tổ trưởng, PHT phụ trách, Hiệu trưởng | Tiến độ nộp, mở phiếu để đánh giá, duyệt (Hiệu trưởng) |
| Giao việc | `/danh-gia/giao-viec` | Như trên; chỉ máy tính | Giao số lượng việc từng người mỗi tháng, nhận hoặc từ chối đề nghị thêm việc |
| Cả năm của tôi | `/danh-gia/ca-nam?nam=` | Người có hồ sơ nhân sự | Điểm 12 tháng, trung bình quý và năm, tự xếp loại năm, kết quả đã chốt, kiến nghị, in Mẫu 02 |
| Xếp loại quý, năm | `/danh-gia/xep-loai?ky=` | Tổ trưởng, PHT phụ trách (xem); Hiệu trưởng (chốt) | Trung bình, mức gợi ý, chỉ tiêu xuất sắc, chốt và bỏ chốt, xuất Excel |
| Kiến nghị | `/danh-gia/kien-nghi` | Hiệu trưởng | Đọc và trả lời; chấp nhận thì phiếu tự mở lại |
| Cấu hình | `/danh-gia/cau-hinh` | Quản trị | Nhân sự (tổ, vị trí), tổ, vị trí và danh mục việc, hạn nộp |
| In phiếu | `/in/danh-gia/thang?ids=`, `/in/danh-gia/nam?nam=&nguoi=` | Người xem được phiếu | Mẫu 01, Mẫu 02 khổ A4 |
| Phiếu một người | `/danh-gia/phieu/:id` | Chuỗi đánh giá của người đó | Chấm chặng tổ, duyệt chặng Hiệu trưởng, trả lại, mở lại |

- Code: web `apps/web/src/pages/staff-eval/`; API `apps/api/src/modules/staff-eval/` (`/api/v1/staff-eval`); công thức và 10 tiêu chí `packages/shared/src/staff-eval*.ts`; dữ liệu gốc `apps/api/src/seeds/staff-eval-catalog.ts`.
- Điểm: Tiêu chí 1 (30) + Tiêu chí 2 (70); STAFF chia 3, Hiệu trưởng/PHT chia 6; xếp loại ≥ 90 / 70 / 50.
- Quyền xem điểm: cá nhân, tổ trưởng, PHT phụ trách, Hiệu trưởng. Quản trị thấy tiến độ, không thấy điểm.
- Kỳ: quý và năm = trung bình các tháng có điểm đã duyệt. Chỉ tiêu xuất sắc 20% (25% khi có căn cứ) theo toàn trường và từng nhóm vị trí; hàm thuần ở `packages/shared/src/staff-eval-summary.ts`.
- Job `staff-eval-reminders` (07:00 hằng ngày) nhắc hạn nộp, hạn tổ đánh giá, hạn trả lời kiến nghị; mỗi mốc một lần (`StaffEvalReminder`).
- Điểm không gửi cho robot AI, không ghi log.
- Vai trò mới `STAFF` (Nhân viên): chỉ dùng Thông báo, Thời khóa biểu, Đánh giá, Tài khoản.
- Dữ liệu mẫu: `pnpm --filter @sotd/api db:seed-demo` tạo 5 tổ, 3 nhân viên (`ketoan@`, `vanthu@`, `yte@`), phiếu tháng trước ở đủ trạng thái và việc đã giao tháng này.

## 8. Tài khoản cá nhân — `/tai-khoan`

Mở từ menu avatar góc phải. Code: `apps/web/src/pages/account/`, API `modules/account/`.

| Trang | Đường dẫn | Tính năng |
|---|---|---|
| Thông tin cá nhân | `/tai-khoan/thong-tin` | Họ tên, email, cách đăng nhập (mật khẩu / Google), vai trò, lớp, chức vụ (Lớp trưởng, Cờ đỏ, GV nề nếp); học sinh xem **Hồ sơ học sinh** của mình |
| Thay đổi thông tin | `/tai-khoan/chinh-sua` | Sửa họ tên |
| Đổi mật khẩu | `/tai-khoan/doi-mat-khau` | Mật khẩu 6–72 ký tự; đổi xong các thiết bị khác bị đăng xuất. Tài khoản chỉ dùng Google thấy thông báo "không dùng mật khẩu" |
| Xóa tài khoản | (hộp thoại từ menu) | Nhập mật khẩu, hoặc **Xác nhận bằng Google** với tài khoản không có mật khẩu |
| Thông báo đẩy | (công tắc trong menu) | Bật/tắt trên từng thiết bị; iPhone/iPad cần "Thêm vào Màn hình chính" trước |

API: `PATCH /account`, `POST /account/password`, `DELETE /account`, `GET /account/profile`, `GET /push/vapid-public-key`, `POST/DELETE /push/subscriptions`.

---

## 9. Phần chạy nền và tiện ích

| Thành phần | Mô tả | Code |
|---|---|---|
| Nhập Excel | Tải mẫu → xem trước lỗi/cảnh báo → nhập; tối đa 2 MB; loại: `lop`, `doi-tuong-cham`, `tieu-chi`, `co-do`, `gv-ne-nep`, `ho-so-hoc-sinh` | `components/table/ImportModal.tsx`, `apps/api/src/modules/import/` |
| Xuất Excel | Mọi bảng có nút xuất (`.../export`) | `components/table/exportUrl.ts`, `apps/api/src/modules/reports/excel.ts` |
| Thông báo đẩy (Web Push) | Báo duyệt tài khoản, đề nghị xem lại, đơn ra ngoài, thông báo mới | `apps/api/src/modules/push/notifier.ts` |
| Job `appeal-overdue` | Mỗi giờ: nhắc đề nghị quá 48 giờ | `apps/api/src/jobs/appeal-overdue.ts` |
| Job `leave-overdue` | Nhắc học sinh quá giờ chưa về | `apps/api/src/jobs/leave-overdue.ts` |
| Job `retention` | 00:30 hằng ngày: dọn mã OTP, vé đăng ký hết hạn, tài khoản/đơn/thông báo cũ, ảnh cũ | `apps/api/src/jobs/retention.ts` và `*-retention.ts` |
| Kho file | Thư mục `STORAGE_DIR` trên máy chủ, chỉ đọc qua Signed URL | `apps/api/src/modules/files/` |
| Thư điện tử | SMTP (OxMail), chờ kết nối 10 giây, thử lại 1 lần, gộp kết nối (D-121) | `apps/api/src/lib/mailer.ts` |
| Kiểm tra sống | `GET /api/v1/health` | `apps/api/src/modules/health/` |

Lệnh quản trị trên máy chủ (`apps/api/src/cli/`): `db:seed` (tạo Quản trị/Hiệu trưởng), `user:set-role <email> <ROLE>`, `jobs:retention`, `push:keys`, `notify-admins`.

---

## 10. Đường dẫn cũ tự chuyển hướng

| Cũ | Mới |
|---|---|
| `/cham-diem`, `/cham-diem/lich-su` | `/ne-nep/cham-diem`, `/ne-nep/cham-diem/lich-su` |
| `/xem-lai` | `/ne-nep/xem-lai` |
| `/ket-qua` | `/ne-nep/tong-ket/chi-tiet` |
| `/bao-cao` | `/ne-nep/tong-ket/xep-hang` |
| `/ne-nep/tieu-chi`, `/ne-nep/phong-khu-vuc`, `/quan-ly/tieu-chi` | `/ne-nep/noi-dung` |
| `/quan-ly/co-do` | `/ne-nep/nhan-su/co-do` |
| `/quan-ly/ne-nep` | `/ne-nep/nhan-su/gv-ne-nep` |
| `/hoc-vu/ra-ngoai` | `/hoc-vu/ra-vao-truong` |
| `/xac-nhan-email` | `/dang-nhap` |
| `/tai-khoan` | `/tai-khoan/thong-tin` |
| Đường dẫn không tồn tại | `/` (trang đầu tiên trong menu) |

---

## 11. Tra nhanh: muốn làm X thì vào đâu?

| Việc cần làm | Vào |
|---|---|
| Chấm điểm một phòng/lớp | Quản lý nề nếp → Chấm điểm |
| Sửa dòng điểm vừa chấm sai | Chấm điểm → tab Lịch sử (trong 24 giờ) |
| Lớp muốn khiếu nại điểm | Tổng kết → Chi tiết điểm → Đề nghị xem lại |
| Xử lý khiếu nại | Quản lý nề nếp → Xem lại |
| Xem xếp hạng thi đua tuần | Tổng kết → Xếp hạng tuần |
| Thêm tiêu chí / mức trừ | Nội dung chấm → mở nội dung → tab Tiêu chí |
| Thêm phòng/khu vực để chấm | Nội dung chấm → mở nội dung → tab Đối tượng |
| Gán học sinh Cờ đỏ | Quản lý nhân sự chấm nề nếp → Cờ đỏ |
| Gán GV phụ trách nề nếp | Quản lý nhân sự chấm nề nếp → GV phụ trách nề nếp |
| Duyệt tài khoản mới | Quản lý tài khoản → Duyệt tài khoản |
| Khóa / đổi vai trò / đặt lại mật khẩu | Quản lý tài khoản → Danh sách tài khoản |
| Tạo lớp, gán GVCN, lớp trưởng | Quản lý lớp học |
| Xem/sửa hồ sơ học sinh | Quản lý lớp học → Học sinh |
| Sửa thời khóa biểu | Học vụ → Thời khóa biểu → Sửa toàn trường / Sửa từng lớp |
| Học sinh xin ra ngoài | Học vụ → Quản lý học sinh ra/vào trường |
| Bảo vệ ghi nhận ra/về | Quản lý học sinh ra/vào trường (màn hình cổng) |
| Đăng thông báo | Học vụ → Thông báo → Tạo thông báo |
| Bật thông báo trên điện thoại | Avatar → công tắc Thông báo trên thiết bị này |
