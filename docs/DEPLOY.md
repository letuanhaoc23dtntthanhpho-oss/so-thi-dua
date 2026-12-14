# Triển khai lên VPS

Áp dụng D-25, D-112..D-115. Chuẩn bị VPS, DNS, Docker xem [`VPS_SETUP.md`](VPS_SETUP.md). Tài liệu này **không** chứa địa chỉ máy chủ thật: các giá trị đó nằm trong file cục bộ `deploy/.deploy.local.ps1` (bị `.gitignore`).

## 1. Kiến trúc

```
Internet ──80/443──> web (Caddy: HTTPS tự động, phục vụ web tĩnh, proxy /api/*)
                        └──> api (Fastify, cổng 3000, chỉ trong mạng Docker)
                                ├──> db (Postgres 17, volume pgdata, không mở cổng)
                                └──> converter (Gotenberg, mạng riêng không internet, mục 12)
```

Trên VPS (`/srv/sotd/`):

| Đường dẫn   | Nội dung                                                                                                                                                               |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app`       | liên kết tới bản đang chạy (`releases/<thời điểm>`)                                                                                                                    |
| `releases/` | 5 bản gần nhất (mã nguồn dùng để build)                                                                                                                                |
| `.env`      | cấu hình + bí mật, `chmod 600`, chỉ nằm trên VPS                                                                                                                       |
| `files/`    | kho file (`STORAGE_DIR`, D-23)                                                                                                                                         |
| `backups/`  | sao lưu hằng đêm (14 bản DB, 3 gói files mới nhất) + bản trước deploy/khôi phục `*-pre` (10 bản DB, 2 gói files); `LAST_FAILED` xuất hiện khi lần sao lưu gần nhất lỗi |
| `caddy/`    | dữ liệu chứng chỉ HTTPS                                                                                                                                                |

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
6. Tạo tài khoản và dữ liệu mẫu: `bash /srv/sotd/app/deploy/seed.sh demo` (hoặc `seed.sh` không có dữ liệu mẫu). Script chạy `db:seed` (và `db:seed-demo`) rồi **xóa mật khẩu `SEED_ADMIN/PRINCIPAL/DEMO_PASSWORD` khỏi `.env`** (giữ khóa, giá trị rỗng, `chmod 600`) để chúng không nằm lại trong container API. Giá trị rỗng = bỏ qua seed. Chạy lại cần mật khẩu thì script hỏi (nhập ẩn). Nếu `.env` của bản đã cài từ trước vẫn còn các mật khẩu này, xóa một lần sau khi seed xong: `sed -i -E 's/^(SEED_(ADMIN|PRINCIPAL|DEMO)_PASSWORD)=.*/\1=/' /srv/sotd/.env && chmod 600 /srv/sotd/.env && sotd up -d api`.
7. `bash /srv/sotd/app/deploy/install-cron.sh` (cron sao lưu 02:00 giờ VN).

Để gõ lệnh ngắn trên VPS, đặt alias (một lần):

```bash
alias sotd='docker compose -p sotd --env-file /srv/sotd/.env -f /srv/sotd/app/docker-compose.prod.yml'
```

## 3. Chạy CLI trong container

Image giữ đủ `node_modules` (gồm Prisma CLI và `tsx`) nên mọi lệnh package chạy trực tiếp:

| Việc                                     | Lệnh                                                                                           |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Áp migration                             | `sotd run --rm api pnpm -s db:deploy` (deploy.ps1 tự chạy)                                     |
| Tạo Quản trị/Hiệu trưởng từ `SEED_*`     | `bash /srv/sotd/app/deploy/seed.sh` (bọc `db:seed` + xóa mật khẩu khỏi `.env`)                 |
| Dữ liệu mẫu                              | `bash /srv/sotd/app/deploy/seed.sh demo` (cần `ALLOW_DEMO_IN_PRODUCTION=true`)                 |
| Nạp tổ, vị trí và danh mục việc cho Đánh giá nhân sự (chạy lại an toàn, không ghi đè phần đã sửa, không khôi phục phần đã xóa) | `sotd run --rm api pnpm -s db:seed-staff-eval` (chạy một lần sau khi áp migration; CLI chạy bằng `tsx` từ mã nguồn trong image, không có trong `dist/`) |
| Gửi thư cho Quản trị viên đang hoạt động | `sotd run --rm -T api pnpm -s notify:admins "<tiêu đề>" "<nội dung>"` (backup.sh dùng khi lỗi) |
| Sinh khóa VAPID                          | `sotd run --rm api pnpm -s push:keys`                                                          |
| Dọn dữ liệu cũ thủ công                  | `sotd run --rm api pnpm -s jobs:retention`                                                     |
| Đổi vai trò                              | `sotd run --rm api pnpm -s user:set-role <email> <ROLE>`                                       |

(Job dọn dữ liệu cũng tự chạy 00:30 hằng ngày trong API nên không cần cron riêng.)

## 4. Cập nhật phiên bản

Trên máy bạn: `.\deploy\deploy.ps1` (mặc định `HEAD`) hoặc `.\deploy\deploy.ps1 -Ref <nhánh|commit>`. Script: `git archive` (chỉ phần đã commit — có thay đổi chưa commit thì cảnh báo) → `scp` → trên VPS: sao lưu `*-pre` (không sao lưu được thì dừng, chưa đổi gì) → build → `prisma migrate deploy` → khởi động → chờ `/api/v1/health` trong container tối đa 90 giây → kiểm tra Caddyfile hợp lệ và container web còn chạy → **kiểm tra qua Caddy** (như người dùng thật): `https://$SITE_DOMAIN/` và `/api/v1/health` (curl `--resolve` về 127.0.0.1, thử lại tới ~60 giây để Caddy/chứng chỉ kịp sẵn sàng).

Build dùng `--pull` (image nền node/caddy nhận bản vá bảo mật) và `compose pull db` (best-effort, chỉ bản vá trong Postgres 17.x; container db được tạo lại nếu có image mới).

**Rollback.** Lỗi ở bất kỳ bước nào ⇒ dựng lại image cũ. Nếu bước migration đã bắt đầu và số migration đã áp thay đổi (hoặc có migration dở dang, hoặc không đọc được `_prisma_migrations`), script **dừng api/web, khôi phục DB từ bản `-pre` vừa tạo trong lần chạy này** (DROP/CREATE + `pg_restore --exit-on-error`, như `restore.sh`), rồi mới bật image cũ và kiểm tra lại health, in rõ `ROLLBACK KHỎE` hoặc `ROLLBACK KHÔNG KHỎE`. Dữ liệu người dùng ghi từ lúc sao lưu `-pre` đến lúc rollback sẽ mất. Lần cài đầu (chưa có bản `-pre`) không khôi phục DB. Nếu khôi phục DB lỗi, script không bật code cũ và in lệnh `restore.sh` để làm tay. Migration chưa đổi DB thì không khôi phục.

Riêng lỗi chứng chỉ HTTPS (Caddy trả lời được khi bỏ qua kiểm tra chứng chỉ nhưng chứng chỉ chưa hợp lệ) chỉ **cảnh báo**, không rollback vì không do bản mới; lần cài đầu mà Caddy chưa trả lời qua HTTPS (DNS chưa trỏ) cũng chỉ cảnh báo.

Deploy chạy tách khỏi phiên ssh (`remote-run.sh`): rớt mạng giữa chừng thì VPS vẫn làm tiếp; xem lại bằng `tail -f /srv/sotd/incoming/sotd-<thời điểm>.log`. Deploy, sao lưu và khôi phục dùng chung khóa `/srv/sotd/.ops.lock` nên không chạy chồng nhau.

## 5. Sao lưu và khôi phục

- Tự động 02:00 hằng đêm (`backup.sh`): `sotd-db-<ts>.dump` (pg_dump `-Fc`) + `sotd-files-<ts>.tar.gz`. Giữ 14 bản DB nhưng chỉ **3 gói files mới nhất** (gói files lớn; DB cũ hơn không còn gói files đi kèm). Bản `-pre` tự tạo trước mỗi deploy/khôi phục/xóa dữ liệu: 10 bản DB, 2 gói files, tách riêng nên deploy nhiều lần không đẩy bản hằng đêm ra. Log: `/srv/sotd/backups/backup.log`.
- Trước khi sao lưu, script kiểm tra đĩa trống: cần ≥ 2 × (bản DB hằng đêm gần nhất + thư mục files), tối thiểu 1 GB; không đủ thì dừng và báo.
- Sao lưu lỗi (mã thoát khác 0): ghi `/srv/sotd/backups/LAST_FAILED` (thời điểm + vài dòng log cuối; tự xóa khi lần sau thành công) và gửi thư cho mọi Quản trị viên đang hoạt động qua `notify:admins` (cố gắng hết sức: cần DB + SMTP chạy; image phải đã chứa CLI này).
- Khôi phục thật bị lỗi giữa chừng: script in đường dẫn bản `-pre` vừa tạo và lệnh để quay lại trạng thái trước khi khôi phục.
- Tải về máy mỗi tuần: `.\deploy\pull-backup.ps1` (lưu vào `-Dest`, hoặc `$BackupDest` trong `deploy/.deploy.local.ps1`, mặc định `$HOME\sao-luu-vps`; nên để ngoài thư mục mã nguồn).
- Thử khôi phục không đụng dữ liệu thật: `bash /srv/sotd/app/deploy/restore.sh --test /srv/sotd/backups/sotd-db-<ts>.dump` (lấy khóa chung như deploy; **dừng với lỗi** nếu thiếu hoặc hỏng gói files đi kèm — nên chỉ dùng được cho 3 bản hằng đêm mới nhất).
- Khôi phục thật: `bash /srv/sotd/app/deploy/restore.sh <file.dump>` — phải gõ `KHOI PHUC`; script tự sao lưu trạng thái hiện tại trước, giữ thư mục files cũ dưới tên `files.before-restore-<ts>`. Sau khi nạp DB, script chạy `db:deploy` bằng image đang chạy để đưa bản sao lưu cũ lên đúng schema hiện tại rồi mới bật api/web.

## 6. Xóa dữ liệu demo để dùng thật

`bash /srv/sotd/app/deploy/reset-data.sh` — gõ `XOA SACH`; lấy khóa chung, hỏi mật khẩu Quản trị/Hiệu trưởng nếu `.env` đã xóa chúng (nhập ẩn), tự sao lưu `-pre`, xóa DB + files, tạo lại cấu trúc, tạo lại Quản trị/Hiệu trưởng từ `SEED_*`, xóa lại mật khẩu `SEED_*` khỏi `.env`, gỡ `ALLOW_DEMO_IN_PRODUCTION`.

## 7. Đổi cấu hình (SMTP, khóa…)

Sửa `/srv/sotd/.env` rồi `sotd up -d api` (compose tạo lại container với biến mới). Production **bắt buộc** `SMTP_HOST`: `setup-env.sh` đặt giá trị giữ chỗ `smtp.chua-cau-hinh.invalid` — API vẫn chạy nhưng không gửi được OTP đến khi điền `SMTP_HOST/PORT/USER/PASS` thật (hộp thư `thongbao@<tên miền>`, D-113); có thể dùng `bash /srv/sotd/app/deploy/set-smtp.sh` để nhập cấu hình bằng câu hỏi (mật khẩu nhập ẩn). Mật khẩu có ký tự đặc biệt cần đặt trong dấu nháy đơn `'...'`.

## 8. Xem log và trạng thái

```bash
sotd ps
sotd logs --tail 100 -f api
sotd logs --tail 100 web
tail -n 50 /srv/sotd/backups/backup.log
```

## 9. Tiêu đề bảo mật HTTP

Caddy (`docker/web/Caddyfile`) đặt `Strict-Transport-Security`, `X-Content-Type-Options`, `Permissions-Policy` cho mọi phản hồi và bỏ `Server`. `Content-Security-Policy`, `Referrer-Policy`, `X-Frame-Options` dùng tiền tố `?` (chỉ đặt khi chưa có) nên `/api/*` giữ giá trị chặt do API (helmet) đặt (`default-src 'none'`, `no-referrer`), còn web tĩnh nhận CSP của SPA (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; …; frame-ancestors 'none'`). SPA build ra không có script nội tuyến (`dist/index.html` chỉ có `<script type="module" src>`); service worker `/sw.js` cùng nguồn; nén ảnh phía trình duyệt đặt `useWebWorker: false`. Thêm script/CDN bên ngoài thì phải nới CSP tương ứng. Kiểm tra sau deploy: `curl -sI https://<tên miền>/ | grep -i content-security` và `curl -sI https://<tên miền>/api/v1/health`.

## 10. Bật đăng nhập bằng Google

Tùy chọn. Chưa cấu hình thì nút "Tiếp tục với Google" tự ẩn, đăng ký/đăng nhập bằng email vẫn chạy bình thường.

1. Vào [Google Cloud Console](https://console.cloud.google.com/), tạo một dự án mới.
2. **APIs & Services → OAuth consent screen**: loại **External**; tên ứng dụng "Sổ Thi Đua & Học Vụ"; email hỗ trợ; tên miền ứng dụng `quangninhedu.com`; scope `openid`, `email`, `profile`. Bấm **Publish app** để chuyển sang Production (scope cơ bản không cần Google duyệt; để chế độ Testing thì chỉ tài khoản được thêm tay đăng nhập được).
3. **Credentials → Create credentials → OAuth client ID**, loại **Web application**. Ở **Authorized redirect URIs** thêm:
   - `https://quangninhedu.com/api/v1/auth/google/callback`
   - (máy dev, tùy chọn) `http://localhost:5173/api/v1/auth/google/callback`
4. Sao chép **Client ID** và **Client secret** vào `/srv/sotd/.env` (hoặc nhập khi chạy `setup-env.sh`):
   ```
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   ```
   Để trống một trong hai = tắt Google. Không commit hay dán hai giá trị này vào tài liệu/chat.
5. Chạy `sotd up -d api` để API nạp biến mới.

Google có thể mất từ 5 phút đến vài giờ để cấu hình mới có hiệu lực; trong lúc đó nút Google có thể báo lỗi `redirect_uri_mismatch` hoặc `invalid_client` — chờ rồi thử lại, kiểm tra URI khớp từng ký tự.

Lưu ý vận hành: Quản trị `Gỡ liên kết Google` chỉ bỏ liên kết hiện tại; lần đăng nhập Google tiếp theo bằng cùng email sẽ tự liên kết lại. Muốn chặn truy cập hãy `Khóa tài khoản`.

## 11. Bật trợ lý robot AI

Tùy chọn. Không có `GEMINI_API_KEY` thì robot tự ẩn (`GET /api/v1/auth/providers` trả `assistant: false`), phần còn lại của web chạy bình thường.

1. Vào [Google AI Studio](https://aistudio.google.com/apikey), đăng nhập tài khoản Google của nhà trường và bấm **Create API key** (gói miễn phí).
2. Ghi khóa vào `/srv/sotd/.env` (hoặc nhập khi chạy `setup-env.sh`):
   ```
   GEMINI_API_KEY=...
   GEMINI_MODEL=gemini-flash-lite-latest
   ASSISTANT_DAILY_LIMIT=1000
   ASSISTANT_AUDIENCE=staff
   ```
   Không commit hay dán khóa vào tài liệu/chat. `GEMINI_MODEL` mặc định là bản Flash mới nhất; đổi tên model ở đây nếu Google ngừng bản cũ.
3. Chạy `sotd up -d api` để API nạp biến mới.

**Đối tượng (`ASSISTANT_AUDIENCE`):** mặc định `staff` = chỉ người đã đăng nhập, ACTIVE, không bị khóa và không phải học sinh (giáo viên, GVCN, Phó HT, HT, Quản trị, Bảo vệ) mới thấy và dùng robot; khách/học sinh/tài khoản chờ duyệt không thấy robot và `POST /assistant/chat` trả 403 `assistant_forbidden`. Lý do: điều khoản Gemini API (hiệu lực 23/03/2026) yêu cầu người dùng từ 18 tuổi và cấm ứng dụng hướng tới người dưới 18; học sinh là trẻ vị thành niên. Chỉ đặt `all` khi nhà trường chấp nhận rủi ro này hoặc đã đổi sang nhà cung cấp cho phép trẻ vị thành niên.

Giới hạn (bộ đếm trong bộ nhớ, đếm lại khi API khởi động lại): khách (chỉ khi `all`) 60 câu/giờ/IP (IPv6 tính theo /64) và tối đa 30% `ASSISTANT_DAILY_LIMIT` câu/ngày cho mọi khách, người đã đăng nhập 30 câu/giờ/tài khoản, cả hệ thống `ASSISTANT_DAILY_LIMIT` câu/ngày (giờ VN) để không vượt hạn mức miễn phí. Kiểm `TRUST_PROXY=true` để IP khách đúng khi chạy sau Caddy. Quá giới hạn trả 429 `assistant_rate_limited`; Gemini lỗi/quá 20 giây trả 503 `assistant_unavailable`.

Quyền riêng tư: chỉ câu hỏi (đã che email và số dài), lịch sử chat ngắn, trang đang mở, vai trò và quyền được gửi tới Google Gemini; không gửi tên, email, điểm hay dữ liệu học sinh. Log chỉ ghi độ dài câu hỏi.

**Sửa tri thức của robot không cần build lại:** tệp mặc định là `apps/api/knowledge/knowledge.md` (đã nằm trong image). Muốn sửa trên VPS: chép tệp ra `/srv/sotd/knowledge.md`, thêm vào dịch vụ `api` của `docker-compose.prod.yml` mục `volumes: - /srv/sotd/knowledge.md:/data/knowledge.md:ro`, đặt `ASSISTANT_KNOWLEDGE_FILE=/data/knowledge.md` trong `.env` rồi `sotd up -d api`. Bảng "Điểm neo" trong tệp phải khớp danh mục ở `packages/shared/src/guide-targets.ts` (id lạ chỉ bị cảnh báo trong log).

**Chạy lại bản cũ hơn migration `20261213100000_staff_role` (vai trò `STAFF`).** Bản cũ không biết giá trị `STAFF` của enum `Role`, nên mọi tài khoản đang là Nhân viên phải đổi sang Giáo viên trước khi dựng image cũ (kể cả khi rollback không khôi phục DB): `UPDATE "User" SET "role" = 'TEACHER' WHERE "role" = 'STAFF';`. Nhãn Nhân viên và hồ sơ nhân sự không mất (hồ sơ nằm ở `StaffProfile`), nhưng các tài khoản đó sẽ thấy giao diện giáo viên cho tới khi lên lại bản mới và đổi vai trò về Nhân viên. Migration `20261213200000_staff_eval_review_fixes` chỉ thêm cột và bảng nên bản cũ vẫn chạy được.

**Migration `20261214100000_staff_eval_summary` (D-126)** chỉ thêm bảng mới, không cần chạy lệnh nào sau khi triển khai; bản cũ hơn vẫn chạy được trên DB đã có các bảng này.

**Nạp tổ, vị trí, danh mục việc đánh giá nhân sự.** Chạy `db:seed-staff-eval` một lần, ngay sau khi triển khai bản có migration `20261213100100_staff_evaluation` và **trước** khi tạo vị trí hoặc đổi tên tổ bằng tay (lệnh nhận diện tổ, vị trí theo tên nên tạo trước sẽ sinh bản trùng).

## 12. Bộ chuyển đổi Word/Excel/PowerPoint (D-128)

Dịch vụ `converter` (Gotenberg, bản chỉ có LibreOffice, ghim theo digest) chuyển tệp Office trong thông báo sang PDF để xem ngay trên web. API gọi qua `GOTENBERG_URL` đặt sẵn trong `docker-compose.prod.yml`; không cần khai báo gì trong `.env`.

- Cô lập: mạng riêng `convert` (`internal: true`) chỉ có `api` và `converter`, không internet, không thấy `db`; hệ tệp chỉ đọc, `/tmp` trong RAM, bỏ mọi đặc quyền, trần 2 GB RAM và 2 CPU. Không mở cổng ra ngoài.
- API không phụ thuộc `converter`: dịch vụ này dừng thì web vẫn chạy, tệp mới ở trạng thái "đang chuẩn bị" và được chuyển tiếp trong vòng 2 phút sau khi dịch vụ chạy lại.
- Deploy: image được kéo trước migration; kéo hoặc khởi động `converter` lỗi chỉ in CẢNH BÁO, không làm quay lui bản deploy.
- `converter` gọi ngược được cổng 3000 của `api` (chung mạng `convert`) nhưng không có phiên đăng nhập và không thấy DB.
- Xem log: `sotd logs --tail 50 converter`. Khởi động lại: `sotd restart converter`.
- Chuyển lại một tệp báo lỗi: `UPDATE "AnnouncementAttachment" SET "previewState" = 'PENDING', "previewAttempts" = 0 WHERE "id" = '<id>';` rồi chờ tối đa 2 phút.
- Tắt hẳn: bỏ dòng `GOTENBERG_URL` và dịch vụ `converter` rồi deploy; tệp Office trở lại chỉ tải về.
- Nâng phiên bản: đổi cả tag và digest, thử lại một tệp `.xlsx` có sheet ẩn (không được hiện) trước khi deploy.
