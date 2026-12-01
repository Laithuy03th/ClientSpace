# STATUS

Cập nhật: 01/12/2026. Chưa deploy, chưa push. MongoDB Atlas (dev) đã kết nối; Cloudinary (dev, `clientspace/dev`) đã bật.

## Tổng quan 266 yêu cầu

| | verified | implemented_unverified | in_progress | blocked_external | not_started | tổng |
|---|---|---|---|---|---|---|
| P0 | 92 | 0 | 0 | 2 | 0 | 94 |
| P1 | 133 | 3 | 0 | 1 | 0 | 137 |
| P2 | 19 | 3 | 0 | 13 | 0 | 35 |
| Tổng | 244 | 6 | 0 | 16 | 0 | 266 |

Chi tiết và lý do từng dòng: [FEATURE_MATRIX.md](FEATURE_MATRIX.md) mục “Chưa verified”. **Chưa thể gọi là hoàn thành toàn bộ.**

## Kết quả chạy gần nhất (01/12/2026, Windows 11, Node 22.13, MongoDB 8 local)

| Lệnh | Kết quả |
|---|---|
| `npm run typecheck`, `npm run lint` | pass |
| `npm test` | pass, 137/137 trong 12 tệp |
| `npm run build` | pass |
| `E2E_OIDC=1 npx playwright test` trên server production local | pass, 44/44 (3 bài Cloudinary chạy riêng) |
| E2E với Cloudinary thật: ảnh, video, ghi âm | pass, 3/3 |
| `node scripts/crawl.mjs` sáng, tối (`DARK=1`), tiếng Anh (`EN=1`) | 381 lượt mỗi bản, 0 lỗi, axe 0 |
| `check:matrix`, `check:i18n --strict` (2.097 chuỗi giao diện, 528 thông báo), `check:secrets`, `check:licenses` | pass |
| `npm audit` | 0 lỗ hổng |
| Sao lưu → khôi phục vào sandbox local | 29/29 |
| `npm run spike:cloudinary`, tài khoản thật, folder mode dynamic | pass |
| MongoDB Atlas 8.0 (dev): kết nối, migration, index | pass |
| SMTP với máy chủ local thật (đăng nhập, thư, trả về, TLS) | pass |
| Google: callback với tài khoản thật | **not run** |
| SMTP với nhà cung cấp thật | **not run** |
| Gỡ lời và AI với nhà cung cấp thật | **not run** (chỉ máy chủ giả) |
| Web push qua FCM/Mozilla/Apple | **not run** |
| Sao lưu/khôi phục trên Atlas, Render, pipeline GitLab | **not run** |
| Safari iOS, Android thật, trình đọc màn hình | **not run** |

## Bổ sung ngày 01/12/2026

- Đăng nhập JWT (HS256 rồi mã hoá A256GCM), email SMTP, Google OAuth: `src/lib/jwt.ts`, `src/modules/notifications/smtp.ts`, `src/modules/auth/oauth.ts`.
- Phòng duyệt: trực tiếp và ai đang xem, chấm màu, ghi âm, PDF nhiều trang, chồng mờ, tô khác biệt, bối cảnh, trình chiếu.
- Phát triển studio: trang giới thiệu có đồng ý của khách, lời hỏi thành lead, mã QR kiểm chứng biên bản, “Nên làm tiếp”, dòng thời gian kéo được, dự án mẫu.
- Tiếng Anh toàn giao diện, email, thông báo, thông báo lỗi. Bài viết và điều khoản chỉ tiếng Việt.
- Gỡ lời video (tắt mặc định), xoá media studio đã đóng (tắt mặc định), link lịch không lưu trong database, API v1 phân trang.

## Cần chủ dự án

1. Điền `.env`: `GOOGLE_*`, `SMTP_*` + `EMAIL_FROM`. Không gửi vào chat, không commit. Sau đó `npm run mail:test -- <địa chỉ của bạn>` và thử nút Google.
2. Tuỳ chọn: `ANTHROPIC_API_KEY`, `VAPID_*`, `TRANSCRIBE_*`.
3. Quyết định: giá, điều khoản, thời hạn lưu dữ liệu (SEC-10, `RETENTION_CLOSED_MEDIA_DAYS`), và khi nào được deploy.
4. Repo GitHub `origin` đang public: đổi private trước khi push.

## Việc tiếp theo

1. Khi có tài khoản: callback Google; SMTP thật; pipeline GitLab (OPS-03); deploy và smoke test (OPS-04, OPS-11).
2. Sao lưu/khôi phục trên Atlas. Lưu ý `.env` trỏ Atlas: `e2e-up.sh` luôn dùng DB local, `seed --reset` từ chối DB không phải local.
3. Thử trên iPhone, Android và trình đọc màn hình.
4. Nhiều instance: kênh trực tiếp cần pub/sub, hiện chạy trong một tiến trình và có hỏi lại định kỳ dự phòng.
5. Rủi ro deploy: host free có thể không đủ RAM để build; phương án build trong CI ghi ở DEPLOY_FREE.

## Cách tiếp tục

Mở phiên mới trong thư mục này và dùng:

> Đọc docs/STATUS.md và docs/FEATURE_MATRIX.md, chạy các kiểm tra trong README, rồi làm tiếp mục “Việc tiếp theo” theo ClientSpace_Master_Prompt_Claude.md. Chưa deploy nếu tôi chưa cho phép.

Quy trình local: `npm run db:local` (giữ mở) → `bash scripts/e2e-up.sh` → `E2E_OIDC=1 npx playwright test` → `node scripts/crawl.mjs` (cần seed mới: `bash scripts/e2e-up.sh --no-build`, và `MONGODB_URI` local). Cloudinary: `bash scripts/e2e-up.sh --no-build --cloudinary` rồi `E2E_CLOUDINARY=1 npx playwright test cloudinary`.
