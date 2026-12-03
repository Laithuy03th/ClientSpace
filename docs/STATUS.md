# STATUS

Cập nhật: 03/12/2026. Chủ dự án đã deploy trên Vercel: https://client-space-nine.vercel.app (Hobby, hàm ở `hkg1`). Database là Atlas `clientspace_dev` (AWS Hong Kong) với dữ liệu mẫu; Cloudinary thật (`clientspace/dev`). Audit theo vai trò và tốc độ: [ROLE_AUDIT.md](ROLE_AUDIT.md).

## Tổng quan 362 yêu cầu (266 gốc + 96 V2)

| | verified | implemented_unverified | in_progress | blocked_external | not_started | tổng |
|---|---|---|---|---|---|---|
| P0 | 92 | 0 | 0 | 2 | 0 | 94 |
| P1 | 204 | 1 | 0 | 1 | 0 | 206 |
| P2 | 43 | 3 | 0 | 16 | 0 | 62 |
| Trong đó V2 | 92 | 1 | 0 | 3 | 0 | 96 |
| Tổng | 339 | 4 | 0 | 19 | 0 | 362 |

Chi tiết từng dòng: [FEATURE_MATRIX.md](FEATURE_MATRIX.md). Audit V2: [V2_GAP_AUDIT.md](V2_GAP_AUDIT.md). Vai trò: [ROLES.md](ROLES.md). **Chưa thể gọi là hoàn thành toàn bộ**: 19 mục chờ tài khoản hoặc hạ tầng bên ngoài, 4 mục chưa đủ bằng chứng.

## Kết quả chạy gần nhất (02/12/2026, Windows 11, Node 22.13, MongoDB 8 local)

| Lệnh | Kết quả |
|---|---|
| 03/12, sau khi tối ưu cho Vercel: `npx tsc --noEmit`, `npx eslint .`, `check:i18n --strict`, `check:secrets`, `check:licenses`, `check:matrix` | pass |
| 03/12: `npx vitest run` | pass, 200/200 trong 18 tệp (thêm `tests/jobs-inline.test.ts`: job chạy sau khi trả lời, job hẹn giờ để sau, đồng hồ không chạy lại trong 5 phút) |
| 03/12: `next build` và `E2E_OIDC=1 npx playwright test` với `JOBS_INLINE=true` (giống Vercel) | pass, 51/51 (3 bài Cloudinary bỏ qua, chạy riêng khi cần). Sau lượt chạy, hàng đợi local đã tự chạy hết: 120 tự động hoá, 47 thư (outbox dev), 16 sự kiện, sweep và đối soát; chỉ còn job hẹn giờ tương lai và 1 job dead-letter seed cố ý tạo |
| 03/12: quét toàn bộ lịch sử git (1.438 đối tượng) tìm giá trị bí mật trong `.env` và mật khẩu mẫu | pass, 0 lần trùng, không có tệp `.env` hay `.accounts.local.md` trong lịch sử |
| 03/12: Google trên bản Vercel | pass: Google nhận redirect URI production và chuyển tới trang chọn tài khoản |
| `npx tsc --noEmit`, `npx eslint .` | pass |
| `npx vitest run` | pass, 198/198 trong 17 tệp (02/12, sau khi đổi đơn giá AI và thêm dự phòng khi model từ chối) |
| `npm run build` | pass |
| `E2E_OIDC=1 npx playwright test` | pass, 50/50 (lượt đầy đủ 47 đạt + 3 bài đăng nhập chạy lại sau khi sửa bộ chọn nút); thêm bài con mắt/Google 1/1; 3 bài Cloudinary chạy riêng |
| `node scripts/crawl.mjs` sáng, tối (`DARK=1`), tiếng Anh (`EN=1`), gồm các màn hình V2 | 432 lượt mỗi bản ở 1440×900, 768×1024, 390×844: 0 lỗi, axe 0 |
| `check:matrix`, `check:i18n --strict` (2.724 chuỗi giao diện, 676 thông báo), `check:secrets`, `check:licenses`, `npm audit` | pass, 0 lỗ hổng |
| Atlas dev: migration 0004 và `npm run db:v2` | pass: 3 phạm vi, 2 thay đổi (1 đã chốt), 2 vấn đề, 2 gói, 17 sự kiện |
| `npm run db:more` (mẫu dự án, mẫu báo giá, form brief, trường tuỳ chỉnh, bộ lọc, hoá đơn định kỳ, báo cáo định kỳ, người chốt theo chủ đề, tiêu chuẩn thương hiệu, bằng chứng sửa, chiến dịch, kịch bản, link khách, lời mời, mã giảm giá, liên hệ) | pass: chạy cả chuỗi rich → v2 → more trên database tạm, mở 21 màn hình bằng đúng vai trò, mọi trang 200 và có dữ liệu; rồi chạy lên Atlas dev 16/16 bước; chạy lần hai không thêm gì |
| `npm run ai:check` | pass với endpoint giả lập (gửi đúng `fallbacks: default` và beta header); với khoá thật **not run** (chờ `ANTHROPIC_API_KEY`) |
| Đọc mức dùng tài khoản Cloudinary thật (Admin API usage) | pass, 3,24% |
| E2E với Cloudinary thật (ảnh, video, ghi âm) sau khi thêm chốt hạn mức | pass, 3/3 |
| Bản build chạy với `.env` (Atlas + Cloudinary), đăng nhập chủ studio, khách, quản trị nền tảng; mở màn hình V2 trên điện thoại | pass, mọi trang 200, không tràn ngang |
| `node scripts/perf.mjs` | landing LCP 1,37 s trên điện thoại giả lập (trước 2,5 s); server p95 ≤ 83 ms |
| Google: client ID và redirect URI `{APP_URL}/api/auth/google/callback` | pass (02/12: Google chuyển tới trang chọn tài khoản, không còn `redirect_uri_mismatch`) |
| Google: đăng nhập trọn vẹn với tài khoản thật | **not run** (cần chủ dự án bấm chọn tài khoản trên trình duyệt) |
| SMTP với nhà cung cấp thật, AI và gỡ lời thật, web push thật | **not run** |
| Sao lưu mã hoá từ Atlas dev → khôi phục vào sandbox local | pass, 29/29 (lượt đầu bắt được 2 gói “đang hoạt động” không có đơn đã xác nhận do script mẫu; đã sửa script và dữ liệu) |
| Quay về bản trước V2 trên database V2 (OPS-10) | pass, 44/44 E2E của bản cũ |
| Render, pipeline GitLab | **not run** |
| Safari iOS, Android thật, trình đọc màn hình | **not run** |

## Bổ sung ngày 01–02/12/2026 (V2)

- W1: yêu cầu có mã → phạm vi khách chốt → thay đổi với các phương án giá/hạn/đầu ra → khách chốt trên điện thoại → phạm vi mới, change request, yêu cầu thanh toán nháp, việc, quyết định.
- W2: gom góp ý trái nhau, người chốt theo chủ đề và uỷ quyền có hạn, danh sách giao làm, bằng chứng sửa có khoanh vùng, khách xác nhận từng mục.
- W3: kịch bản khoảng thấp–cao (chỉ nội bộ), gói bàn giao có điều kiện, biên nhận ba mức, manifest có digest.
- W4–W5: chiến dịch nhiều ô, tiêu chuẩn thương hiệu, sổ quyết định, chạy thử giao việc, số liệu có định nghĩa, nhật ký sự kiện dựng lại được, gợi ý AI có nguồn (tắt mặc định), chặn upload theo mức dùng cả tài khoản Cloudinary.
- Màu xanh lá, hiệu ứng tắt được, ảnh và phim mẫu, dữ liệu mẫu trên Atlas với 16 tài khoản cho mọi vai trò.
- Mọi ô mật khẩu có nút con mắt. Nút Google luôn hiện ở dev; chưa có khoá thì khoá và ghi rõ thiếu gì.

## Bổ sung ngày 01/12/2026

- Đăng nhập JWT (HS256 rồi mã hoá A256GCM), email SMTP, Google OAuth: `src/lib/jwt.ts`, `src/modules/notifications/smtp.ts`, `src/modules/auth/oauth.ts`.
- Phòng duyệt: trực tiếp và ai đang xem, chấm màu, ghi âm, PDF nhiều trang, chồng mờ, tô khác biệt, bối cảnh, trình chiếu.
- Phát triển studio: trang giới thiệu có đồng ý của khách, lời hỏi thành lead, mã QR kiểm chứng biên bản, “Nên làm tiếp”, dòng thời gian kéo được, dự án mẫu.
- Tiếng Anh toàn giao diện, email, thông báo, thông báo lỗi. Bài viết và điều khoản chỉ tiếng Việt.
- Gỡ lời video (tắt mặc định), xoá media studio đã đóng (tắt mặc định), link lịch không lưu trong database, API v1 phân trang.

## Cần chủ dự án

1. Vercel → Settings → Environment Variables: thêm `CRON_SECRET` (chuỗi ngẫu nhiên ≥ 16 ký tự) rồi Redeploy, để cron hằng ngày chạy hàng đợi.
2. Email cho bản Vercel: `EMAIL_PROVIDER=smtp` và `SMTP_*`, `EMAIL_FROM` (Gmail mật khẩu ứng dụng hoặc Resend). Chưa có thì không đăng ký bằng mật khẩu, không quên mật khẩu, không gửi thư mời hay nhắc duyệt.
3. Bản Vercel dùng database mẫu, mọi tài khoản mẫu chung một mật khẩu: đổi mật khẩu hoặc xoá các tài khoản `@mocxanh.test` (nhất là `nentang@`) trước khi có người dùng thật.
4. Tuỳ chọn: `ANTHROPIC_API_KEY` và `AI_MONTHLY_CAP_CENTS`, `VAPID_*`, `TRANSCRIBE_*`.
5. Quyết định: giá, điều khoản, thời hạn lưu dữ liệu (SEC-10, `RETENTION_CLOSED_MEDIA_DAYS`), gói Vercel khi bán thật (Hobby không dùng cho mục đích thương mại).
6. Repo GitHub đang public: mã nguồn ai cũng đọc được (không có bí mật trong lịch sử).

## Việc tiếp theo

0. Thử với 3–5 studio thật theo phần 27.3 (EXP); thêm `ANTHROPIC_API_KEY` để chạy DGR-07, CNS-03, MEM-08 thật.
1. SMTP thật cho bản Vercel; pipeline CI (OPS-03, repo đang ở GitHub nên cần chuyển `.gitlab-ci.yml` sang GitHub Actions nếu chủ dự án muốn).
2. Sao lưu/khôi phục trên Atlas. Lưu ý `.env` trỏ Atlas: `e2e-up.sh` luôn dùng DB local, `seed --reset` từ chối DB không phải local.
3. Thử trên iPhone, Android và trình đọc màn hình.
4. Nhiều instance: kênh trực tiếp cần pub/sub, hiện chạy trong một tiến trình và có hỏi lại định kỳ dự phòng.
5. Rủi ro deploy: host free có thể không đủ RAM để build; phương án build trong CI ghi ở DEPLOY_FREE.

## Cách tiếp tục

Mở phiên mới trong thư mục này và dùng:

> Đọc docs/STATUS.md và docs/FEATURE_MATRIX.md, chạy các kiểm tra trong README, rồi làm tiếp mục “Việc tiếp theo” theo ClientSpace_Master_Prompt_Claude_V2.md. Chưa deploy nếu tôi chưa cho phép.

Quy trình local: `npm run db:local` (giữ mở) → `bash scripts/e2e-up.sh` → `E2E_OIDC=1 npx playwright test` → `node scripts/crawl.mjs` (cần seed mới: `bash scripts/e2e-up.sh --no-build`, và `MONGODB_URI` local). Cloudinary: `bash scripts/e2e-up.sh --no-build --cloudinary` rồi `E2E_CLOUDINARY=1 npx playwright test cloudinary`.
