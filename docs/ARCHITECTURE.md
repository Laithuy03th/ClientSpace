# Kiến trúc

```
Trình duyệt ──► Next.js (một tiến trình)
                 ├─ src/proxy.ts        request id, CSP nonce, noindex, no-store
                 ├─ src/app/**          trang, Server Actions, Route Handlers
                 ├─ src/lib/**          env, db, session + JWT, quyền, validate, log, i18n
                 └─ src/modules/**      nghiệp vụ; chỉ lớp này chạm MongoDB
                        │        │         │
                     MongoDB  Cloudinary  SMTP
```

## Đường đi của một thay đổi

Server Action (`src/lib/action.ts`) hoặc Route Handler (`src/lib/api.ts`) → kiểm tra Origin → xác thực lại phiên → dựng ngữ cảnh workspace → rate limit bền vững → Zod với danh sách trường cho phép → hàm nghiệp vụ → transaction → kết quả DTO. Layout không bao giờ được coi là lớp bảo vệ.

## Ngữ cảnh và quyền

`memberCtx`, `clientCtx`, `guestCtx` là ba cánh cửa tách biệt, không có đường chuyển đổi. Mọi truy vấn tenant lấy `workspaceId` từ ngữ cảnh. Quyền dự án tính bằng `projectRight`, còn danh sách, tìm kiếm, đếm và export dùng cùng quy tắc đó ở dạng bộ lọc `projectScope`.

## Phiên đăng nhập

Cookie HttpOnly chứa JWE (A256GCM) bọc một JWT ký HS256. JWT mang `sid` ngẫu nhiên; MongoDB chỉ giữ `sha256(sid)`. Mỗi request phải qua cả hai bước: giải mã + kiểm chữ ký, rồi tìm phiên còn hiệu lực. Nhờ vậy đăng xuất và thu hồi có tác dụng ngay, điều mà JWT thuần không làm được.

## Media

`MediaProvider` có ba bản: `cloudinary`, `local` (dev/test), `bundled` (mẫu đi kèm repo). Trình duyệt tải thẳng lên provider bằng tham số do server ký cho một intent; `finalize` đọc lại sự thật từ provider. Mọi lượt đọc đi qua `/api/media/[id]/content`, kiểm quyền lại mỗi lần. Ảnh xem trước luôn được proxy; tệp gốc chuyển hướng tới URL có hạn.

## Job

Job nằm trong MongoDB, nhận bằng lease, thử lại có backoff và jitter, quá số lần thì vào dead-letter để quản trị replay. `tick()` chạy một lượt sweep cho mỗi giờ dù có bao nhiêu runner gọi vào. Gọi bằng `npm run jobs:run` hoặc `POST /api/jobs/run` có bí mật. Không có `setInterval` trong tiến trình web, nên host ngủ không làm mất việc.

## Cache

Trang và API riêng tư là `private, no-store`. React `cache()` chỉ sống trong một request. Dữ liệu duyệt được làm mới bằng polling 8 giây, thông báo 30 giây, tự dừng khi tab ẩn hoặc mất quyền.

## Giao dịch

Dùng transaction snapshot/majority cho: lời mời, chỗ ngồi, finalize upload, quyết định duyệt, chuyển báo giá, phân bổ tiền, hoàn tiền, kích hoạt gói, credit, sổ retainer. Hiệu ứng ngoài hệ thống không bao giờ nằm trong transaction; chúng được ghi thành job cùng transaction đó.

## Module

`auth` · `workspaces` · `clients` · `requests` · `projects` · `media` · `proofing` · `quotes` · `invoices` · `billing` · `time` · `reporting` · `notifications` · `ops` · `admin` · `ai` · `demo`.
