# ClientSpace

Cổng khách hàng và phòng duyệt cho studio thiết kế, video và web. Khách gửi yêu cầu, góp ý ngay trên ảnh hoặc trên video, duyệt đúng phiên bản, xem khoản cần trả và nhận tệp bàn giao.

Trạng thái thật của từng yêu cầu: [docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md). Kết quả kiểm tra gần nhất: [docs/STATUS.md](docs/STATUS.md). **Chưa deploy.**

## Công nghệ

Next.js 16 (App Router, Server Actions, Route Handlers), React 19, TypeScript, Tailwind 4, MongoDB (driver gốc, transaction), Cloudinary, SMTP. Một ứng dụng duy nhất cho cả giao diện lẫn API.

## Chạy trên máy

Cần Node ≥ 22.12 và Git. Không cần tài khoản trả phí, không cần cài MongoDB.

```bash
npm ci
cp .env.example .env        # rồi điền AUTH_SECRET và ENCRYPTION_KEYS, xem bên dưới
npm run db:local            # terminal 1: MongoDB replica set ở 127.0.0.1:27027
npm run db:migrate          # terminal 2
npm run db:seed             # in ra mật khẩu dùng cho các tài khoản mẫu
npm run dev                 # http://localhost:3000
```

Tạo bí mật:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"          # AUTH_SECRET, JWT_SECRET
node -e "console.log('v1:'+require('crypto').randomBytes(32).toString('base64url'))"    # ENCRYPTION_KEYS
```

Tài khoản mẫu (dữ liệu tổng hợp): `an@studio.test` chủ studio, `thu@studio.test` quản lý, `dang@studio.test` thành viên, `phuong@khach.test` khách, `bao@khungtre.test` studio khác, `admin@clientspace.test` quản trị nền tảng.

## Đăng nhập, JWT và email

| Việc | Cấu hình | Nếu để trống |
|---|---|---|
| Đăng ký, đăng nhập bằng email và mật khẩu | `AUTH_PASSWORD_ENABLED=true` và một cách gửi email | Không có email thì không gửi được thư xác minh |
| Phiên đăng nhập JWT mã hoá | `JWT_SECRET` (hoặc suy ra từ `AUTH_SECRET`) | Dùng `AUTH_SECRET` |
| Google OAuth | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`; callback `{APP_URL}/api/auth/google/callback` | Nút Google ẩn |
| Email SMTP | `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Thông báo trong app vẫn chạy, email ghi là “không gửi” |

Kiểm tra SMTP: `npm run mail:test` (chỉ kết nối) hoặc `npm run mail:test -- dia-chi@example.com` (gửi một thư thật). Trên máy dev có thể đặt `EMAIL_PROVIDER=dev_outbox`, thư được ghi vào `.data/outbox` và không rời khỏi máy.

## Kiểm tra

```bash
npm run typecheck && npm run lint && npm test && npm run build
npm run check:matrix && npm run check:i18n -- --strict && npm run check:secrets && npm run check:licenses
bash scripts/e2e-up.sh && E2E_OIDC=1 npx playwright test     # server production cục bộ ở cổng 3100
node scripts/crawl.mjs        # mọi màn hình × 3 kích thước + axe; DARK=1 cho giao diện tối
```

## Giới hạn cần biết

- Media `local` chỉ dành cho dev và test; production bắt buộc Cloudinary và bị từ chối khởi động nếu đặt sai.
- Cloudinary, Google, SMTP, Atlas, Render thật chưa được thử vì chưa có tài khoản. Danh sách ở mục “Chưa verified” của ma trận.
- Không tự trừ tiền, không chữ ký số, không quét virus, không hoá đơn điện tử theo luật thuế.
- Giá gói là “giá thử nghiệm”, điều khoản là bản mẫu. Chủ dự án phải duyệt trước khi bán.

## Tài liệu

[PRD](docs/PRD.md) · [Kiến trúc](docs/ARCHITECTURE.md) · [Dữ liệu](docs/DATA_MODEL.md) · [Quyền](docs/PERMISSIONS.md) · [API](docs/API.md) · [Quy tắc nghiệp vụ](docs/BUSINESS_RULES.md) · [Bảo mật](docs/SECURITY.md) · [Chi phí](docs/COST_AND_LIMITS.md) · [Deploy](docs/DEPLOY_FREE.md) · [Vận hành](docs/OPERATIONS.md) · [Nghiệm thu](docs/RELEASE_CHECKLIST.md) · [Quyết định](docs/DECISIONS.md) · [Design system](docs/DESIGN_SYSTEM.md) · [Luồng UX](docs/UX_FLOWS.md) · [Kiểm tra UI](docs/UI_CHECKLIST.md)
