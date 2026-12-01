# API

Phần lớn thay đổi đi qua Server Actions, không phải API công khai. Dưới đây là các Route Handler.

## Quy ước

- Thành công: `{ "data": …, "requestId": "…" }`. Lỗi: `{ "error": { "code", "message", "fields?" }, "requestId" }`.
- Cookie mutation phải cùng origin. API v1 dùng `Authorization: Bearer cs_key_…`, không dùng cookie.
- Mọi phản hồi riêng tư: `Cache-Control: private, no-store`.

| Mã | HTTP | Nghĩa |
|---|---|---|
| UNAUTHENTICATED | 401 | Chưa đăng nhập hoặc phiên đã bị thu hồi |
| FORBIDDEN, REAUTH_REQUIRED | 403 | Thiếu quyền, hoặc cần xác minh lại |
| NOT_FOUND | 404 | Không có, hoặc không được biết là có |
| VALIDATION_ERROR | 422 | `fields` chỉ ra từng ô |
| CONFLICT, VERSION_SUPERSEDED | 409 | Dữ liệu đã đổi, hoặc đã có phiên bản mới |
| QUOTA_EXCEEDED, FEATURE_UNAVAILABLE, PAYMENT_PENDING | 402 | Gói hoặc tiền |
| RATE_LIMITED | 429 | Chờ rồi thử lại |
| PROVIDER_UNAVAILABLE | 503 | Cloudinary, SMTP hoặc dịch vụ ngoài |

## Nội bộ (cookie)

| Đường dẫn | Việc |
|---|---|
| `GET /api/auth/{google\|oidc}/start`, `/callback` | OAuth PKCE S256 + state + nonce |
| `POST /api/media/upload-intents`, `/finalize`, `/cancel` | Vòng đời tải tệp; lặp lại an toàn |
| `GET /api/media/{id}/content?r=thumb\|preview\|stream\|original` | Đọc có kiểm quyền, hỗ trợ Range |
| `GET /api/media/{id}/access` | Cấp lại quyền xem video có hạn |
| `GET /api/review/{did}/feed` | Làm mới phòng duyệt |
| `GET /api/review/{did}/live` | SSE: tín hiệu có thay đổi và ai đang xem; không mang nội dung |
| `GET /api/showcase/{slug}/{id}` | Ảnh trên trang giới thiệu, kiểm bốn điều kiện mỗi lượt (công khai) |
| `GET /verify/{mã}` | Trang kiểm chứng biên bản (công khai) |
| `GET /api/search`, `GET /api/notifications` | Theo quyền hiện tại |
| `GET /api/export/{slug}/{kind}?format=csv\|json` | Xuất bảng; từ trang thứ hai cần xác minh lại |
| `GET /api/calendar/{token}.ics?ws=slug` | Lịch cá nhân, không có việc riêng tư |
| `GET /api/health`, `GET /api/ready` | Không lộ cấu hình |
| `POST /api/jobs/run` | `Authorization: Bearer JOBS_RUNNER_SECRET` |

## API v1 (API key)

Tạo ở Cài đặt → Tích hợp (gói có `api`). Khoá chỉ hiện một lần, lưu dạng băm, có phạm vi, hạn dùng và danh sách origin cho CORS.

`GET /api/v1/projects` — phạm vi `projects:read`, mới nhất trước. `limit` 1–100 (mặc định 100), `cursor` lấy từ `nextCursor` của trang trước; `nextCursor: null` là hết.

`POST /api/v1/requests` — phạm vi `requests:write`, 20 lần/giờ mỗi khoá.

```json
{ "clientId": "24 ký tự hex", "title": "Banner trang chủ", "description": "Cần 3 kích thước…", "idempotencyKey": "op_bat_ky_cua_ban" }
```

Trả 201, hoặc 200 kèm `"duplicate": true` khi gửi lại cùng `idempotencyKey`.

## Webhook gửi đi (dùng được với Zapier/Make qua “Catch Hook”)

Sự kiện: `project.created`, `project.status`, `version.published`, `feedback.created`, `review.requested`, `review.approved`, `review.changes_requested`, `request.submitted`, `invoice.issued`, `payment.confirmed`. Không phải tích hợp native.

```json
{ "version": 1, "id": "…", "event": "review.approved", "workspaceId": "…", "createdAt": "…", "data": { "projectId": "…", "summary": "…" } }
```

Đầu mục: `X-ClientSpace-Event`, `X-ClientSpace-Delivery` (dùng để chống trùng), `X-ClientSpace-Signature: t=<giây>,v1=<hex>`.

```js
const [t, v1] = sig.split(',').map((x) => x.split('=')[1]);
const ok = crypto.createHmac('sha256', secret).update(t + '.' + rawBody).digest('hex') === v1 && Math.abs(Date.now() / 1000 - t) < 300;
```

Nội dung nội bộ không được đưa vào `summary`. Thử lại tối đa 5 lần; 20 lần hỏng liên tiếp thì tạm dừng endpoint. Địa chỉ nội bộ, metadata cloud và chuyển hướng tới đó đều bị chặn.

## Webhook nhận vào

`POST /api/webhooks/{provider}`: kiểm chữ ký trên raw body, lệch giờ tối đa 5 phút, chống trùng theo event id, xong mới xử lý. Chưa có nhà cung cấp thanh toán nào được bật.
