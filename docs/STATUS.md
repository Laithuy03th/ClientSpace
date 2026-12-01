# STATUS

Cập nhật: 01/12/2026. Chưa deploy, chưa push. MongoDB Atlas (dev) đã kết nối; Cloudinary (dev, `clientspace/dev`) đã bật.

## Tổng quan 266 yêu cầu

| | verified | implemented_unverified | in_progress | blocked_external | not_started | tổng |
|---|---|---|---|---|---|---|
| P0 | 92 | 0 | 0 | 2 | 0 | 94 |
| P1 | 132 | 2 | 2 | 1 | 0 | 137 |
| P2 | 17 | 5 | 0 | 12 | 1 | 35 |
| Tổng | 241 | 7 | 2 | 15 | 1 | 266 |

Chi tiết và lý do từng dòng: [FEATURE_MATRIX.md](FEATURE_MATRIX.md) mục “Chưa verified”. **Chưa thể gọi là hoàn thành toàn bộ.**

## Kết quả chạy gần nhất (01/12/2026, Windows 11, Node 22.13, MongoDB 8 local)

| Lệnh | Kết quả |
|---|---|
| `npm run typecheck` | pass |
| `npm run lint` | pass, 0 lỗi, 0 cảnh báo |
| `npm test` | pass, 116/116 trong 8 tệp |
| `npm run build` | pass, không cảnh báo |
| Clone sạch không `.env`: `npm ci`, typecheck, build, 116 test | pass |
| Build với heap 460 MB | pass khi `BUILD_SKIP_TYPECHECK=1`; **fail** nếu kiểm kiểu trong build (cần ~615 MB). RAM tổng lúc build 2,8 GB |
| `E2E_OIDC=1 npx playwright test` trên server production local | pass, 34/34 |
| `node scripts/crawl.mjs` sáng và tối | 366 lượt mỗi bản, 0 lỗi, axe 0 |
| `npm run check:matrix`, `check:i18n`, `check:secrets`, `check:licenses` | pass |
| `npm audit` | 0 lỗ hổng |
| Sao lưu → khôi phục vào sandbox | 28/28 |
| Google: tạo yêu cầu uỷ quyền tới accounts.google.com | pass với client id giả |
| Google: callback với tài khoản thật | **not run** |
| SMTP với máy chủ local thật (đăng nhập, thư, trả về, TLS) | pass |
| SMTP với nhà cung cấp thật | **not run** |
| `npm run spike:cloudinary`, tài khoản thật, folder mode dynamic | pass, tất cả |
| `review.spec.ts` với `MEDIA_PROVIDER=cloudinary`, DB local | pass, 10/10 |
| Video 10,3 MB tải 2 đoạn qua trình duyệt lên Cloudinary | pass |
| MongoDB Atlas 8.0 (dev, `clientspace_dev`): kết nối, migration, index | pass |
| Sao lưu/khôi phục trên Atlas, Render, pipeline GitLab | **not run** |
| Safari iOS, Android thật, trình đọc màn hình | **not run** |

## Bổ sung theo yêu cầu ngày 01/12/2026

- Phiên đăng nhập là JWT ký HS256 rồi mã hoá A256GCM, có xoay khoá, vẫn thu hồi tức thì: `src/lib/jwt.ts`, `src/lib/session.ts`, `tests/auth.test.ts`.
- Email qua SMTP: `src/modules/notifications/smtp.ts`, `npm run mail:test`.
- Google OAuth: có từ trước, nút tự hiện khi có `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET`.

## Cần chủ dự án

1. Điền `.env`: `GOOGLE_*`, `SMTP_*` + `EMAIL_FROM`. Không gửi vào chat, không commit.
   Repo GitHub `origin` đang public: đổi private trước khi push. `.env` trỏ Atlas, nhưng `e2e-up.sh` luôn dùng DB local và `seed --reset` từ chối DB không phải local.
2. Sau khi điền: `npm run mail:test -- <địa chỉ của bạn>`, `npm run spike:cloudinary`, thử nút Google.
3. Quyết định: giá, điều khoản, thời hạn lưu dữ liệu (SEC-10), và khi nào được deploy.

## Việc tiếp theo

1. Khi có tài khoản: callback Google; SMTP thật; OPS-05 trên Atlas; OPS-03 GitLab.
2. BRD-06: tiếng Anh cho khu studio, quản trị và marketing.
3. PRJ-14 test kéo chỉnh timeline; IMG-12 ghim ngay trên trang PDF; MED-16.
4. AIX-06: chọn nhà cung cấp phiên âm.
5. Rủi ro deploy: host free có thể không đủ RAM để build; phương án build trong CI ghi ở DEPLOY_FREE.
6. Ghi chú kỹ thuật: token lịch ICS đang lưu dạng rõ; `GET /api/v1/projects` chưa phân trang.

## Cách tiếp tục

Mở phiên mới trong thư mục này và dùng:

> Đọc docs/STATUS.md và docs/FEATURE_MATRIX.md, chạy các kiểm tra trong README, rồi làm tiếp mục “Việc tiếp theo” theo ClientSpace_Master_Prompt_Claude.md. Chưa deploy nếu tôi chưa cho phép.

Quy trình local: `npm run db:local` (giữ mở) → `bash scripts/e2e-up.sh` → `E2E_OIDC=1 npx playwright test` → `node scripts/crawl.mjs` (cần seed mới: `bash scripts/e2e-up.sh --no-build`).
