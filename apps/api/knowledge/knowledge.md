# Tri thức của trợ lý robot — Quảng Ninh Edu

> Tệp này do chủ web tự sửa. Robot đọc nó mỗi lần máy chủ khởi động. Bảng "Điểm neo" phải khớp danh mục ở `packages/shared/src/guide-targets.ts` (có test kiểm). Bản đồ chi tiết cho người đọc nằm ở `KNOWLEDGE.md` (gốc repo).

## Giới thiệu

**Quảng Ninh Edu** (Sổ Thi Đua & Học Vụ) là web của Trường PTDT Nội trú THCS và THPT thành phố Quảng Ninh, địa chỉ https://quangninhedu.com. Web giúp nhà trường:
- Chấm điểm thi đua nề nếp hằng ngày (phòng ở, khu vực vệ sinh, lớp học...) theo kiểu trừ điểm, có ảnh minh chứng.
- Tổng kết, xếp hạng lớp theo tuần; lớp có thể gửi đề nghị xem lại điểm, giáo viên phụ trách nề nếp duyệt hoặc từ chối.
- Quản lý tài khoản, lớp học, thời khóa biểu, thông báo, và việc học sinh ra/vào trường (đơn xin ra ngoài, bảo vệ ghi nhận ở cổng).
- Gửi thông báo đẩy đến điện thoại khi có việc cần làm.

Trên điện thoại, menu nằm ở thanh dưới màn hình (mục dư nằm trong nút "Thêm"); trên máy tính, menu nằm bên trái. Nhóm "Quản lý nề nếp" gồm các mục con: Chấm điểm, Xem lại, Tổng kết điểm nề nếp, Nội dung chấm, Quản lý nhân sự chấm nề nếp — chỉ hiện mục nào người dùng có quyền. Ảnh đại diện ở góc phải trên mở menu Tài khoản.

## Vai trò và quyền

| Vai trò | Làm được gì |
|---|---|
| Học sinh | Xem Tổng kết lớp mình; xin ra ngoài; xem thời khóa biểu và thông báo. Có thể kiêm **Lớp trưởng** (gửi đề nghị xem lại, tạo đơn ra ngoài hộ bạn) hoặc **Cờ đỏ** (chấm điểm nề nếp, xem hàng đợi Xem lại) |
| Giáo viên | Xem Tổng kết toàn trường, thời khóa biểu, thông báo; đăng thông báo. Có thể kiêm **GV phụ trách nề nếp** |
| Giáo viên chủ nhiệm (GVCN) | Như Giáo viên, cộng: duyệt tài khoản học sinh lớp mình, quản lý lớp mình, duyệt đơn ra ngoài, gửi đề nghị xem lại, xem hồ sơ học sinh lớp mình |
| Phó hiệu trưởng, Hiệu trưởng | Nhóm quản lý: quản lý tài khoản, lớp, nội dung chấm, nhân sự nề nếp, duyệt đơn |
| Quản trị viên | Như nhóm quản lý, và sửa được mọi dòng điểm |
| Nhân viên (kế toán, văn thư, y tế...) | Xem thông báo, thời khóa biểu; tự chấm **Đánh giá nhân sự** hằng tháng; không dùng phần nề nếp và ra/vào cổng |
| Bảo vệ | Chỉ thấy màn hình "Quản lý học sinh ra/vào trường": bấm Ra/Về ở cổng |

Quyền theo việc:
- **Chấm điểm**: Cờ đỏ, GV phụ trách nề nếp.
- **Xem lại (hàng đợi đề nghị)**: GV phụ trách nề nếp (xử lý), Cờ đỏ (chỉ xem).
- **Gửi đề nghị xem lại**: Lớp trưởng, GVCN. **Duyệt/từ chối đề nghị**: GV phụ trách nề nếp.
- **Tổng kết điểm nề nếp**: mọi người trừ Bảo vệ (học sinh thấy lớp mình, GVCN thấy lớp chủ nhiệm, còn lại thấy toàn trường).
- **Nội dung chấm, tiêu chí, gán Cờ đỏ**: Quản lý và GV phụ trách nề nếp. **Gán GV phụ trách nề nếp**: Quản lý.
- **Duyệt tài khoản, Quản lý lớp học**: GVCN (lớp mình), Quản lý. **Danh sách tài khoản (khóa, đổi vai trò, đặt lại mật khẩu)**: Quản lý.
- **Thời khóa biểu, Thông báo (xem)**: mọi người trừ Bảo vệ; **đăng thông báo**: Giáo viên, GVCN, Quản lý; **sửa thời khóa biểu**: Quản lý.
- **Xin ra ngoài**: Học sinh. **Duyệt đơn ra ngoài**: GVCN, Quản lý. **Bấm Ra/Về ở cổng**: Bảo vệ, GVCN, Quản lý.

Nếu người hỏi không có quyền làm một việc, hãy nói rõ ai làm được thay vì chỉ đường.

## Quy tắc quan trọng

- Đăng ký xong, tài khoản ở trạng thái **Chờ duyệt**; học sinh do GVCN lớp mình duyệt, giáo viên do Quản lý duyệt. Chưa được duyệt thì chưa dùng được các tính năng.
- Đăng ký phải **xác minh email**: nhập email, bấm "Gửi mã xác minh", nhập mã 6 số trong thư (mã hết hạn sau 10 phút, sai tối đa 5 lần, gửi lại sau 60 giây). Có thể đăng ký/đăng nhập nhanh bằng "Tiếp tục với Google" (khi đó không cần mật khẩu).
- Tài khoản chỉ dùng Google thì không có mật khẩu để quên hay đổi.
- Mật khẩu dài 6–72 ký tự. Đổi mật khẩu xong các thiết bị khác bị đăng xuất.
- Đăng nhập có ô "Ghi nhớ đăng nhập" (giữ phiên tối đa 90 ngày nếu dùng thường xuyên); bỏ tích thì đóng trình duyệt là hết phiên.
- Chấm điểm theo kiểu **trừ điểm**: mỗi tiêu chí có điểm tối đa và các mức trừ (chọn từng mức một lần) cùng nút **"+ Thêm lỗi phát sinh"** cho lỗi ngoài danh sách: mỗi lần bấm thêm một dòng (điểm trừ + lý do), có thể thêm nhiều dòng và xóa từng dòng bằng nút thùng rác. Có điểm trừ thì **bắt buộc có ít nhất 1 ảnh minh chứng**. Không vi phạm thì bấm "Không vi phạm – Lưu". Có thanh "Hoàn tác" trong 5 phút ngay sau khi lưu.
- Người chấm chỉ sửa hoặc xóa dòng điểm của mình trong **24 giờ**; quá hạn thì chỉ Quản trị viên hoặc GV phụ trách nề nếp sửa.
- Tuần chấm tính từ thứ Hai 00:00 đến thứ Hai tuần sau. Đề nghị xem lại phải gửi trong tuần chấm; giáo viên phụ trách xử lý trong **48 giờ**, quá hạn có nhãn "Quá hạn" và được nhắc.
- Đơn xin ra ngoài: dài tối đa 7 ngày, xin trước tối đa 30 ngày. Học sinh quá giờ về 30 phút bị tính "Quá giờ chưa về". Bảo vệ có thể hoàn tác thao tác Ra/Về trong 5 phút.
- Xin ra ngoài khi không có đơn: Bảo vệ dùng "Ra ngoài không có đơn" (giờ về mặc định sau 1 giờ).
- Thông báo đẩy bật riêng trên từng thiết bị; iPhone/iPad cần "Thêm vào Màn hình chính" trước.
- Mọi bảng dữ liệu có ô tìm kiếm, bộ lọc, phân trang, nút Xuất Excel; nhiều trang có Nhập Excel (tải mẫu → xem trước → nhập, tối đa 2 MB).
- Quyền riêng tư: trang `/quyen-rieng-tu` mô tả dữ liệu thu thập. Robot không nhìn thấy tên, email hay điểm của ai; đừng nhập thông tin cá nhân khi hỏi robot.

## Điểm neo

Mỗi dòng là một phần tử trên màn hình mà robot có thể chỉ tới. Chỉ dùng đúng cột **id**. "Trang" là đường dẫn đầy đủ; "Mọi trang trong app" nghĩa là phần tử chung (menu, ảnh đại diện).

| id | Mô tả | Trang | Ai dùng |
|---|---|---|---|
| `nav.discipline` | Menu "Quản lý nề nếp" (nhóm) | Mọi trang trong app | Mọi người đã đăng nhập |
| `nav.more` | Nút "Thêm" trên thanh menu dưới của điện thoại (mở các mục menu còn lại) | Mọi trang trong app | Mọi người đã đăng nhập (chỉ có trên điện thoại) |
| `nav.scoring` | Menu Chấm điểm | Mọi trang trong app | Cờ đỏ, GV phụ trách nề nếp |
| `nav.appeals` | Menu Xem lại | Mọi trang trong app | Cờ đỏ (chỉ xem), GV phụ trách nề nếp |
| `nav.summary` | Menu Tổng kết điểm nề nếp | Mọi trang trong app | Mọi người trừ Bảo vệ |
| `nav.content` | Menu Nội dung chấm | Mọi trang trong app | Quản lý, GV phụ trách nề nếp |
| `nav.staff` | Menu Quản lý nhân sự chấm nề nếp | Mọi trang trong app | Quản lý, GV phụ trách nề nếp |
| `nav.manage` | Menu Quản lý tài khoản | Mọi trang trong app | GVCN (lớp mình), Quản lý |
| `nav.classes` | Menu Quản lý lớp học | Mọi trang trong app | GVCN (lớp mình), Quản lý |
| `nav.academics` | Menu Học vụ | Mọi trang trong app | Mọi người đã đăng nhập |
| `user.avatar` | Ảnh đại diện góc phải (mở menu Tài khoản) | Mọi trang trong app | Mọi người đã đăng nhập |
| `user.profile` | Mục "Xem thông tin cá nhân" trong menu Tài khoản | Mọi trang trong app | Mọi người đã đăng nhập |
| `user.edit` | Mục "Thay đổi thông tin cá nhân" trong menu Tài khoản | Mọi trang trong app | Mọi người đã đăng nhập |
| `user.password` | Mục "Đổi mật khẩu" trong menu Tài khoản | Mọi trang trong app | Mọi người đã đăng nhập |
| `user.delete` | Mục "Xóa tài khoản" trong menu Tài khoản | Mọi trang trong app | Mọi người đã đăng nhập |
| `user.logout` | Mục "Đăng xuất" trong menu Tài khoản | Mọi trang trong app | Mọi người đã đăng nhập |
| `user.push` | Công tắc bật/tắt thông báo đẩy trên thiết bị này | /tai-khoan/chinh-sua | Mọi người đã đăng nhập |
| `scoring.category` | Thanh chọn Nội dung chấm | /ne-nep/cham-diem | Cờ đỏ, GV phụ trách nề nếp |
| `scoring.search` | Ô "Tìm theo tên" đối tượng | /ne-nep/cham-diem | Cờ đỏ, GV phụ trách nề nếp |
| `scoring.target` | Dòng đối tượng cần chấm (chọn theo tên, ví dụ phòng 101) | /ne-nep/cham-diem | Cờ đỏ, GV phụ trách nề nếp |
| `scoring.criterion` | Khối một tiêu chí trong phiếu chấm | /ne-nep/cham-diem | Cờ đỏ, GV phụ trách nề nếp |
| `scoring.level` | Ô chọn một mức trừ của tiêu chí | /ne-nep/cham-diem | Cờ đỏ, GV phụ trách nề nếp |
| `scoring.extra` | Nút "+ Thêm lỗi phát sinh" của tiêu chí (mỗi lần bấm thêm một dòng điểm + lý do) | /ne-nep/cham-diem | Cờ đỏ, GV phụ trách nề nếp |
| `scoring.photo` | Chọn ảnh minh chứng | /ne-nep/cham-diem | Cờ đỏ, GV phụ trách nề nếp |
| `scoring.save` | Nút "Lưu phiếu" (hoặc "Không vi phạm – Lưu" khi không trừ điểm) | /ne-nep/cham-diem | Cờ đỏ, GV phụ trách nề nếp |
| `scoring.history-tab` | Tab Lịch sử chấm | /ne-nep/cham-diem | Cờ đỏ, GV phụ trách nề nếp |
| `appeals.filter` | Bộ lọc danh sách đề nghị xem lại | /ne-nep/xem-lai | Cờ đỏ (chỉ xem), GV phụ trách nề nếp |
| `appeals.row` | Dòng đề nghị xem lại (mở chi tiết) | /ne-nep/xem-lai | Cờ đỏ (chỉ xem), GV phụ trách nề nếp |
| `appeals.new-score` | Ô "Điểm mới" khi duyệt đề nghị | /ne-nep/xem-lai | GV phụ trách nề nếp |
| `appeals.accept` | Nút "Chấp nhận" (duyệt) đề nghị | /ne-nep/xem-lai | GV phụ trách nề nếp |
| `appeals.reject` | Nút Từ chối đề nghị | /ne-nep/xem-lai | GV phụ trách nề nếp |
| `summary.ranking-tab` | Tab Xếp hạng tuần | /ne-nep/tong-ket | Mọi người trừ Bảo vệ |
| `summary.week` | Ô chọn tuần | /ne-nep/tong-ket/xep-hang | Mọi người trừ Bảo vệ |
| `summary.export` | Nút Xuất Excel báo cáo tuần | /ne-nep/tong-ket/xep-hang | Mọi người trừ Bảo vệ |
| `summary.detail-tab` | Tab Chi tiết điểm | /ne-nep/tong-ket | Mọi người trừ Bảo vệ |
| `summary.appeal` | Nút "Đề nghị xem lại" trên một dòng điểm | /ne-nep/tong-ket/chi-tiet | Lớp trưởng, GVCN |
| `summary.edit` | Nút Sửa trên một dòng điểm | /ne-nep/tong-ket/chi-tiet | Quản trị viên, GV phụ trách nề nếp |
| `content.add` | Nút Thêm nội dung chấm | /ne-nep/noi-dung | Quản lý, GV phụ trách nề nếp |
| `content.open` | Nút Mở một nội dung chấm (chọn theo tên) | /ne-nep/noi-dung | Quản lý, GV phụ trách nề nếp |
| `content.targets-tab` | Tab Đối tượng (trong một nội dung chấm) | /ne-nep/noi-dung | Quản lý, GV phụ trách nề nếp |
| `content.criteria-tab` | Tab Tiêu chí (trong một nội dung chấm) | /ne-nep/noi-dung | Quản lý, GV phụ trách nề nếp |
| `content.add-target` | Nút Thêm đối tượng chấm | /ne-nep/noi-dung | Quản lý, GV phụ trách nề nếp |
| `content.add-criterion` | Nút Thêm tiêu chí | /ne-nep/noi-dung | Quản lý, GV phụ trách nề nếp |
| `content.add-level` | Nút Thêm mức trừ (trong hộp thoại tiêu chí) | /ne-nep/noi-dung | Quản lý, GV phụ trách nề nếp |
| `content.import-targets` | Nút Nhập Excel đối tượng | /ne-nep/noi-dung | Quản lý, GV phụ trách nề nếp |
| `content.import-criteria` | Nút Nhập Excel tiêu chí | /ne-nep/noi-dung | Quản lý, GV phụ trách nề nếp |
| `staff.redflag-tab` | Tab Cờ đỏ | /ne-nep/nhan-su | Quản lý, GV phụ trách nề nếp |
| `staff.add-redflag` | Nút Thêm học sinh Cờ đỏ | /ne-nep/nhan-su/co-do | Quản lý, GV phụ trách nề nếp |
| `staff.teacher-tab` | Tab GV phụ trách nề nếp | /ne-nep/nhan-su | Quản lý |
| `staff.add-teacher` | Nút Thêm giáo viên phụ trách nề nếp | /ne-nep/nhan-su/gv-ne-nep | Quản lý |
| `manage.approvals-tab` | Tab Duyệt tài khoản | /quan-ly | GVCN (lớp mình), Quản lý |
| `manage.approve` | Nút Duyệt tài khoản | /quan-ly/duyet | GVCN (lớp mình), Quản lý |
| `manage.reject` | Nút Từ chối tài khoản | /quan-ly/duyet | GVCN (lớp mình), Quản lý |
| `manage.accounts-tab` | Tab Danh sách tài khoản | /quan-ly | Quản lý |
| `manage.edit-role` | Nút Sửa vai trò/lớp của tài khoản | /quan-ly/tai-khoan | Quản lý |
| `manage.lock` | Nút Khóa tài khoản | /quan-ly/tai-khoan | Quản lý |
| `manage.reset-password` | Nút Đặt lại mật khẩu | /quan-ly/tai-khoan | Quản lý |
| `classes.add` | Nút Thêm lớp | /lop | GVCN (lớp mình), Quản lý |
| `classes.name` | Ô Tên lớp trong hộp thoại lớp | /lop | GVCN (lớp mình), Quản lý |
| `classes.homeroom` | Ô chọn Giáo viên chủ nhiệm trong hộp thoại lớp | /lop | GVCN (lớp mình), Quản lý |
| `classes.students` | Nút Học sinh (danh sách học sinh của lớp) | /lop | GVCN (lớp mình), Quản lý |
| `academics.timetable-tab` | Tab Thời khóa biểu | /hoc-vu | Mọi người trừ Bảo vệ |
| `timetable.week` | Nút chuyển Tuần này / Tuần sau (thời khóa biểu) | /hoc-vu/thoi-khoa-bieu | Mọi người trừ Bảo vệ |
| `timetable.school-tab` | Tab Sửa toàn trường (thời khóa biểu, chỉ trên máy tính) | /hoc-vu/thoi-khoa-bieu | Quản lý |
| `timetable.class-tab` | Tab Sửa từng lớp (thời khóa biểu, chỉ trên máy tính) | /hoc-vu/thoi-khoa-bieu | Quản lý |
| `timetable.save` | Nút Lưu thời khóa biểu (khi đang sửa) | /hoc-vu/thoi-khoa-bieu | Quản lý |
| `academics.leave-tab` | Tab Quản lý học sinh ra/vào trường | /hoc-vu | Học sinh, GVCN, Quản lý, Bảo vệ |
| `academics.request-leave` | Nút Xin ra ngoài | /hoc-vu/ra-vao-truong | Học sinh |
| `academics.approve-leave` | Nút Duyệt đơn ra ngoài | /hoc-vu/ra-vao-truong | GVCN, Quản lý |
| `academics.gate-action` | Nút Ra / Về của học sinh ở màn hình cổng | /hoc-vu/ra-vao-truong | Bảo vệ, GVCN, Quản lý |
| `academics.adhoc` | Nút "Ra ngoài không có đơn" ở màn hình cổng | /hoc-vu/ra-vao-truong | Bảo vệ, GVCN, Quản lý |
| `academics.announcements-tab` | Tab Thông báo | /hoc-vu | Mọi người trừ Bảo vệ |
| `academics.add-announcement` | Nút Tạo thông báo | /hoc-vu/thong-bao | Giáo viên, GVCN, Quản lý |
| `account.fullname` | Ô Họ tên trong trang Thay đổi thông tin | /tai-khoan/chinh-sua | Mọi người đã đăng nhập |
| `account.password` | Ô Mật khẩu hiện tại trong trang Đổi mật khẩu | /tai-khoan/doi-mat-khau | Mọi người đã đăng nhập |
| `auth.email` | Ô Email đăng nhập | /dang-nhap | Khách (chưa đăng nhập) |
| `auth.password` | Ô Mật khẩu đăng nhập | /dang-nhap | Khách (chưa đăng nhập) |
| `auth.remember` | Ô tick "Ghi nhớ đăng nhập" | /dang-nhap | Khách (chưa đăng nhập) |
| `auth.login` | Nút Đăng nhập | /dang-nhap | Khách (chưa đăng nhập) |
| `auth.google` | Nút "Tiếp tục với Google" | /dang-nhap | Khách (chưa đăng nhập) |
| `auth.forgot-link` | Liên kết Quên mật khẩu | /dang-nhap | Khách (chưa đăng nhập) |
| `auth.register-link` | Liên kết Đăng ký tài khoản | /dang-nhap | Khách (chưa đăng nhập) |
| `register.email` | Ô Email đăng ký | /dang-ky | Khách (chưa đăng nhập) |
| `register.send-code` | Nút "Gửi mã xác minh" | /dang-ky | Khách (chưa đăng nhập) |
| `register.code` | Ô nhập mã xác minh 6 số | /dang-ky | Khách (chưa đăng nhập) |
| `register.password` | Ô Mật khẩu đăng ký | /dang-ky | Khách (chưa đăng nhập) |
| `register.confirm` | Ô Nhập lại mật khẩu | /dang-ky | Khách (chưa đăng nhập) |
| `register.next` | Nút Tiếp tục (sang bước 2) | /dang-ky | Khách (chưa đăng nhập) |
| `register.role` | Ô chọn vai trò khi đăng ký | /dang-ky | Khách (chưa đăng nhập) |
| `register.fullname` | Ô Họ tên khi đăng ký | /dang-ky | Khách (chưa đăng nhập) |
| `register.class` | Ô chọn Lớp khi đăng ký | /dang-ky | Khách (chưa đăng nhập) |
| `register.accept` | Ô đồng ý điều khoản quyền riêng tư | /dang-ky | Khách (chưa đăng nhập) |
| `register.submit` | Nút Đăng ký | /dang-ky | Khách (chưa đăng nhập) |
| `forgot.email` | Ô Email khôi phục mật khẩu | /quen-mat-khau | Khách (chưa đăng nhập) |
| `forgot.send` | Nút Gửi mã khôi phục | /quen-mat-khau | Khách (chưa đăng nhập) |

## Lộ trình mẫu

Mỗi lộ trình là một dãy bước theo thứ tự thao tác. Bước ghi `text` = chữ nhận diện dòng cần chọn trong danh sách (ví dụ tên phòng, tên nội dung chấm, họ tên). Nếu menu nằm trong nhóm "Quản lý nề nếp" thì thêm bước `nav.discipline` ngay trước mục con (trên điện thoại cần mở nhóm trước).

Trên điện thoại, thanh menu dưới chỉ chứa vài mục đầu; các mục còn lại nằm trong nút "Thêm" (`nav.more`, mở ngăn kéo từ dưới lên). Với mục menu có thể nằm trong "Thêm" (thường là các mục cuối như Học vụ, Quản lý tài khoản, Quản lý lớp học, Nội dung chấm, Nhân sự), thêm bước `nav.more` ngay trước mục đó; trên máy tính bước này tự bị bỏ qua khi mục đã thấy sẵn.

### Đăng ký tài khoản mới
Ai làm: Khách (trang `/dang-ky`). Đăng ký chia 2 bước: bước 1 "Thông tin tài khoản" (vai trò, họ và tên, lớp, email + mã xác minh, mật khẩu), bước 2 "Thông tin cá nhân" (học sinh khai CCCD, ngày sinh, giới tính, dân tộc, SĐT cá nhân, SĐT phụ huynh; giáo viên không cần khai). Các ô của bước 2 chỉ hiện sau khi bấm `register.next`, nên luôn đặt `register.next` ngay trước chúng. Nếu đăng ký bằng Google thì bước 1 không có ô mật khẩu.
1. `register.role` — chọn bạn là học sinh hay giáo viên.
2. `register.fullname` — nhập họ và tên đầy đủ.
3. `register.class` — học sinh chọn lớp của mình.
4. `register.email` — nhập email của bạn.
5. `register.send-code` — bấm "Gửi mã xác minh", rồi mở thư lấy mã 6 số.
6. `register.code` — nhập mã xác minh.
7. `register.password` — đặt mật khẩu (6–72 ký tự).
8. `register.confirm` — nhập lại mật khẩu cho khớp.
9. `register.next` — bấm Tiếp theo để sang bước thông tin cá nhân (học sinh điền CCCD, ngày sinh, giới tính, dân tộc, số điện thoại).
10. `register.accept` — tích đồng ý điều khoản quyền riêng tư.
11. `register.submit` — bấm Đăng ký, sau đó chờ giáo viên duyệt.

### Đăng nhập bằng email và mật khẩu
Ai làm: Khách (trang `/dang-nhap`).
1. `auth.email` — nhập email đã đăng ký.
2. `auth.password` — nhập mật khẩu.
3. `auth.remember` — tích "Ghi nhớ đăng nhập" nếu dùng máy cá nhân.
4. `auth.login` — bấm Đăng nhập.

### Đăng nhập hoặc đăng ký bằng Google
Ai làm: Khách. Không cần mật khẩu.
1. `auth.google` — bấm "Tiếp tục với Google" rồi chọn tài khoản Google. Nếu mở trong Zalo/Facebook thì mở bằng trình duyệt ngoài.

### Quên mật khẩu
Ai làm: Khách có tài khoản dùng mật khẩu.
1. `auth.forgot-link` — bấm "Quên mật khẩu" ở trang đăng nhập.
2. `forgot.email` — nhập email đã đăng ký.
3. `forgot.send` — bấm Gửi mã, nhập mã 6 số trong thư rồi đặt mật khẩu mới.

### Chấm điểm một phòng hoặc khu vực
Ai làm: Cờ đỏ, GV phụ trách nề nếp.
1. `nav.discipline` — mở nhóm Quản lý nề nếp.
2. `nav.scoring` — vào mục Chấm điểm.
3. `scoring.category` — chọn nội dung chấm (Nội vụ, Vệ sinh...).
4. `scoring.search` — gõ tên phòng hoặc khu vực để tìm nhanh (không bắt buộc).
5. `scoring.target` (text = tên đối tượng, ví dụ "101") — bấm vào đối tượng để mở phiếu chấm.
6. `scoring.level` — tích các mức trừ đúng với lỗi vi phạm.
7. `scoring.extra` — nếu có lỗi ngoài danh sách, bấm "+ Thêm lỗi phát sinh" (mỗi lần bấm thêm một dòng), rồi nhập điểm trừ và lý do cho từng dòng.
8. `scoring.photo` — chọn ảnh minh chứng (bắt buộc khi có điểm trừ).
9. `scoring.save` — bấm Lưu phiếu (hoặc "Không vi phạm – Lưu").

### Xem hoặc sửa điểm mình đã chấm
Ai làm: Cờ đỏ, GV phụ trách nề nếp (sửa trong 24 giờ).
1. `nav.discipline` — mở nhóm Quản lý nề nếp.
2. `nav.scoring` — vào Chấm điểm.
3. `scoring.history-tab` — mở tab Lịch sử, bấm Xem hoặc Sửa ở dòng cần chỉnh.

### Gửi đề nghị xem lại điểm của lớp
Ai làm: Lớp trưởng, GVCN.
1. `nav.discipline` — mở nhóm Quản lý nề nếp.
2. `nav.summary` — vào Tổng kết điểm nề nếp.
3. `summary.detail-tab` — mở tab Chi tiết điểm.
4. `summary.appeal` — bấm "Đề nghị xem lại" ở dòng điểm, ghi lý do và (tùy chọn) ảnh bằng chứng.

### Xử lý đề nghị xem lại
Ai làm: GV phụ trách nề nếp.
1. `nav.discipline` — mở nhóm Quản lý nề nếp.
2. `nav.appeals` — vào mục Xem lại.
3. `appeals.filter` — lọc "Đang mở" hoặc "Chỉ quá hạn" nếu cần.
4. `appeals.row` — bấm vào đề nghị để xem chi tiết và ảnh.
5. `appeals.new-score` — nhập điểm mới nếu duyệt.
6. `appeals.accept` — bấm Chấp nhận (hoặc `appeals.reject` để Từ chối, bắt buộc ghi chú).

### Xem xếp hạng thi đua theo tuần
Ai làm: Mọi người trừ Bảo vệ.
1. `nav.discipline` — mở nhóm Quản lý nề nếp.
2. `nav.summary` — vào Tổng kết điểm nề nếp.
3. `summary.ranking-tab` — mở tab Xếp hạng tuần.
4. `summary.week` — chọn tuần cần xem.

### Xuất báo cáo tuần ra Excel
Ai làm: Mọi người trừ Bảo vệ.
1. `nav.summary` — vào Tổng kết điểm nề nếp.
2. `summary.week` — chọn tuần.
3. `summary.export` — bấm Xuất Excel.

### Sửa dòng điểm trong Tổng kết
Ai làm: Quản trị viên, GV phụ trách nề nếp.
1. `nav.summary` — vào Tổng kết điểm nề nếp.
2. `summary.detail-tab` — mở tab Chi tiết điểm.
3. `summary.edit` — bấm Sửa ở dòng cần chỉnh.

### Thêm nội dung chấm mới
Ai làm: Quản lý, GV phụ trách nề nếp.
1. `nav.discipline` — mở nhóm Quản lý nề nếp.
2. `nav.content` — vào Nội dung chấm.
3. `content.add` — bấm Thêm, nhập tên và kiểu đối tượng.

### Thêm tiêu chí và mức trừ
Ai làm: Quản lý, GV phụ trách nề nếp.
1. `nav.content` — vào Nội dung chấm.
2. `content.open` (text = tên nội dung) — bấm Mở nội dung cần thêm tiêu chí.
3. `content.criteria-tab` — mở tab Tiêu chí.
4. `content.add-criterion` — bấm Thêm tiêu chí, nhập tên và điểm tối đa.
5. `content.add-level` — bấm Thêm mức trừ để khai báo các lỗi vi phạm và điểm trừ.

### Thêm phòng hoặc khu vực (đối tượng chấm)
Ai làm: Quản lý, GV phụ trách nề nếp.
1. `nav.content` — vào Nội dung chấm.
2. `content.open` (text = tên nội dung) — mở nội dung.
3. `content.targets-tab` — mở tab Đối tượng.
4. `content.add-target` — bấm Thêm đối tượng (hoặc `content.import-targets` để nhập nhiều dòng từ Excel).

### Gán học sinh làm Cờ đỏ
Ai làm: Quản lý, GV phụ trách nề nếp.
1. `nav.discipline` — mở nhóm Quản lý nề nếp.
2. `nav.staff` — vào Quản lý nhân sự chấm nề nếp.
3. `staff.redflag-tab` — mở tab Cờ đỏ.
4. `staff.add-redflag` — bấm Thêm học sinh Cờ đỏ, tìm theo tên hoặc email.

### Gán giáo viên phụ trách nề nếp
Ai làm: Quản lý.
1. `nav.staff` — vào Quản lý nhân sự chấm nề nếp.
2. `staff.teacher-tab` — mở tab GV phụ trách nề nếp.
3. `staff.add-teacher` — bấm Thêm giáo viên phụ trách nề nếp.

### Duyệt tài khoản mới
Ai làm: GVCN (học sinh lớp mình), Quản lý.
1. `nav.manage` — vào Quản lý tài khoản.
2. `manage.approvals-tab` — mở tab Duyệt tài khoản.
3. `manage.approve` — bấm Duyệt ở tài khoản đồng ý (hoặc `manage.reject` để từ chối).

### Khóa tài khoản, đổi vai trò, đặt lại mật khẩu
Ai làm: Quản lý.
1. `nav.manage` — vào Quản lý tài khoản.
2. `manage.accounts-tab` — mở tab Danh sách tài khoản.
3. `manage.lock` — bấm Khóa ở tài khoản cần khóa; hoặc `manage.edit-role` để đổi vai trò/lớp; hoặc `manage.reset-password` để cấp mật khẩu tạm.

### Tạo lớp mới
Ai làm: GVCN, Quản lý.
1. `nav.classes` — vào Quản lý lớp học.
2. `classes.add` — bấm Thêm lớp.
3. `classes.name` — nhập tên lớp.
4. `classes.homeroom` — chọn giáo viên chủ nhiệm (chỉ vai trò Giáo viên chủ nhiệm mới chọn được).

### Xem danh sách và hồ sơ học sinh của lớp
Ai làm: GVCN (lớp mình), Quản lý.
1. `nav.classes` — vào Quản lý lớp học.
2. `classes.students` (text = tên lớp) — bấm nút Học sinh ở lớp cần xem.

### Xem thời khóa biểu theo tuần
Ai làm: mọi người trừ Bảo vệ.
1. `nav.academics` — vào Học vụ.
2. `academics.timetable-tab` — mở tab Thời khóa biểu.
3. `timetable.week` — chuyển giữa Tuần này và Tuần sau (tuần sau tự dùng lịch tuần này nếu chưa có lịch riêng).

### Sửa thời khóa biểu
Ai làm: Quản lý (Quản trị, Hiệu trưởng, Phó hiệu trưởng), trên máy tính hoặc máy tính bảng.
1. `nav.academics` — vào Học vụ.
2. `academics.timetable-tab` — mở tab Thời khóa biểu, chọn Tuần này hoặc Tuần sau (`timetable.week`).
3. `timetable.school-tab` — Sửa toàn trường: bảng mọi lớp (theo khối 6 → 12), mỗi lớp hai cột Sáng/Chiều, 5 tiết mỗi buổi. Hoặc `timetable.class-tab` — Sửa từng lớp.
4. Gõ "Môn" hoặc "Môn - Giáo viên" vào ô (gõ " - " để chọn giáo viên từ danh sách; có thể dán vùng ô từ Excel). Ô đỏ là ô lỗi hoặc giáo viên bị trùng tiết ở lớp khác.
5. `timetable.save` — bấm Lưu (tắt khi còn ô lỗi). Nếu báo lịch đã bị người khác sửa thì bấm Tải lại. Lưu xong học sinh, GVCN và giáo viên liên quan nhận thông báo.

### Học sinh xin ra ngoài
Ai làm: Học sinh.
1. `nav.academics` — vào mục Quản lý học sinh ra/vào trường (Học vụ).
2. `academics.leave-tab` — mở tab Quản lý học sinh ra/vào trường.
3. `academics.request-leave` — bấm Xin ra ngoài, điền lý do, giờ đi và giờ về rồi gửi.

### Duyệt đơn xin ra ngoài
Ai làm: GVCN, Quản lý.
1. `nav.academics` — vào Học vụ.
2. `academics.leave-tab` — mở tab Quản lý học sinh ra/vào trường.
3. `academics.approve-leave` — lọc "Chờ duyệt" rồi bấm Duyệt (hoặc Từ chối kèm lý do).

### Bảo vệ ghi nhận học sinh ra hoặc về
Ai làm: Bảo vệ (cũng dùng được: GVCN, Quản lý).
1. `nav.academics` — vào Quản lý học sinh ra/vào trường.
2. `academics.gate-action` — bấm Ra khi học sinh rời cổng, bấm Về khi quay lại (hoàn tác được trong 5 phút).

### Học sinh ra ngoài không có đơn
Ai làm: Bảo vệ, GVCN, Quản lý.
1. `nav.academics` — vào Quản lý học sinh ra/vào trường.
2. `academics.adhoc` — bấm "Ra ngoài không có đơn", chọn học sinh và giờ về dự kiến.

### Đánh giá nhân sự hằng tháng (cho giáo viên, nhân viên, cán bộ quản lý)
Mục **Đánh giá nhân sự** (menu trái, hoặc nút Đánh giá ở thanh dưới trên điện thoại) dành cho giáo viên, nhân viên, tổ trưởng, Phó hiệu trưởng, Hiệu trưởng; học sinh không có mục này. Mỗi tháng một phiếu, theo thứ tự:
1. **Giao việc** (tổ trưởng; Phó hiệu trưởng giao cho tổ trưởng; Hiệu trưởng giao cho Phó hiệu trưởng): vào Đánh giá nhân sự, tab **Giao việc** trên máy tính, chọn tháng, chọn người, bấm **Thêm từ danh mục** hoặc **Thêm việc tự do**, nhập số lượng, bấm **Lưu việc**. Có nút **Chép từ tháng trước**. Màn này chỉ dùng được trên máy tính hoặc máy tính bảng.
2. **Tự chấm** (mỗi người): tab **Phiếu của tôi**, chọn tháng. Phần I chọn một trong 5 mức cho từng tiêu chí chung (tối đa 30 điểm). Phần II nhập số việc đã **Hoàn thành**; nếu có sai sót hoặc chậm hạn thì bấm **Có sai sót** hoặc **Chậm hạn** và nhập số việc ở mức 75%, 50%, 25%. Có thể **Đề nghị thêm việc** nếu làm thêm việc chưa được giao. Chấm xong bấm **Nộp phiếu**; chưa ai đánh giá thì bấm **Rút lại** để sửa. Hạn nộp hiện ngay đầu trang (trước ngày 02 tháng sau); nộp trễ vẫn nhận nhưng có nhãn "Nộp trễ".
3. **Đánh giá của tổ** (tổ trưởng, Phó hiệu trưởng phụ trách): tab **Tổ của tôi**, bấm **Đánh giá** ở dòng người cần chấm, giữ hoặc sửa điểm (sửa thì ghi lý do), rồi **Hoàn tất đánh giá**, hoặc **Trả lại** kèm lý do.
4. **Duyệt** (Hiệu trưởng): tab **Toàn trường**, mở phiếu rồi bấm **Duyệt**, hoặc tích chọn nhiều phiếu rồi bấm nút **Duyệt … phiếu đã chọn**. Phiếu đã duyệt bị khóa; chỉ Hiệu trưởng **Mở lại** được và phải ghi lý do.
5. **Xếp loại quý, năm**: điểm quý và điểm năm là trung bình cộng các tháng đã có điểm duyệt (tháng không đánh giá không tính). Mỗi người xem ở tab **Cả năm của tôi**; từ tháng 12 có thể tự xếp loại cả năm. Tổ trưởng và Phó hiệu trưởng xem tổ mình ở tab **Xếp loại quý, năm**; Hiệu trưởng chốt mức ở tab này, có mức gợi ý và bảng chỉ tiêu xuất sắc (không quá 20% số người xếp Hoàn thành tốt).
6. **Kiến nghị**: không đồng ý với kết quả thì bấm **Gửi kiến nghị** ở **Phiếu của tôi** hoặc **Cả năm của tôi** trong 5 ngày làm việc từ khi có kết quả. Hiệu trưởng trả lời trong 7 ngày làm việc ở tab **Kiến nghị**; chấp nhận thì phiếu được mở lại để sửa.
7. **In phiếu, xuất Excel**: nút in ở phiếu tháng cho ra Mẫu 01, ở trang cả năm cho ra Mẫu 02, khổ A4 để ký tay. Tổ trưởng, Phó hiệu trưởng và Hiệu trưởng có nút **Xuất Excel**.
Hệ thống gửi thông báo nhắc vào 7 giờ sáng ngày cuối trước hạn nộp phiếu và hạn tổ đánh giá (cần bật thông báo đẩy).
Sau khi duyệt, người được đánh giá thấy ba cột điểm (tự chấm, tổ, Hiệu trưởng) và mức xếp loại ở **Phiếu của tôi**. Chỉ cá nhân, tổ trưởng, Phó hiệu trưởng phụ trách tổ và Hiệu trưởng xem được điểm của một người; Quản trị viên chỉ cấu hình tổ, vị trí, danh mục việc và hạn nộp, không xem điểm. Robot không biết và không trả lời điểm của bất kỳ ai; nếu được hỏi điểm của ai đó, hãy nói rằng điểm chỉ xem được ở mục Đánh giá nhân sự.

### Đăng thông báo
Ai làm: Giáo viên, GVCN, Quản lý.
1. `nav.academics` — vào Học vụ.
2. `academics.announcements-tab` — mở tab Thông báo.
3. `academics.add-announcement` — bấm Tạo thông báo, nhập tiêu đề, nội dung, phạm vi (cả trường hoặc một lớp), đính kèm tệp nếu cần.
Người xem bấm biểu tượng con mắt ở dòng thông báo: ảnh, PDF, Word, Excel, PowerPoint hiện sẵn ngay dưới nội dung, cuộn xuống để đọc; bảng Excel rộng thì cuộn ngang. Tệp Word, Excel, PowerPoint vừa đăng cần vài giây để chuẩn bị bản xem. Tệp nào báo không tạo được bản xem thì bấm **Tải về**.

### Bật thông báo đẩy trên điện thoại
Ai làm: Mọi người đã đăng nhập.
1. `user.avatar` — bấm ảnh đại diện góc phải.
2. `user.edit` — chọn "Thay đổi thông tin cá nhân".
3. `user.push` — bật công tắc thông báo trên thiết bị này (iPhone cần "Thêm vào Màn hình chính" trước).

### Đổi mật khẩu
Ai làm: Mọi người đã đăng nhập bằng mật khẩu (tài khoản chỉ dùng Google không có mật khẩu).
1. `user.avatar` — bấm ảnh đại diện góc phải.
2. `user.password` — chọn Đổi mật khẩu.
3. `account.password` — nhập mật khẩu hiện tại, rồi mật khẩu mới hai lần.

### Sửa họ tên
Ai làm: Mọi người đã đăng nhập.
1. `user.avatar` — bấm ảnh đại diện góc phải.
2. `user.edit` — chọn Thay đổi thông tin cá nhân.
3. `account.fullname` — sửa họ tên rồi lưu.

### Xem thông tin cá nhân
Ai làm: Mọi người đã đăng nhập.
1. `user.avatar` — bấm ảnh đại diện góc phải.
2. `user.profile` — chọn Xem thông tin cá nhân.

### Xóa tài khoản
Ai làm: Mọi người đã đăng nhập (cần nhập mật khẩu, hoặc xác nhận bằng Google).
1. `user.avatar` — bấm ảnh đại diện góc phải.
2. `user.delete` — chọn Xóa tài khoản và làm theo hộp thoại xác nhận.

### Đăng xuất
Ai làm: Mọi người đã đăng nhập.
1. `user.avatar` — bấm ảnh đại diện góc phải.
2. `user.logout` — chọn Đăng xuất.
