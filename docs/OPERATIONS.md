# Vận hành

## Sao lưu

```bash
BACKUP_PASSPHRASE=… npm run backup            # backups/<thời điểm>/
```

Đọc toàn bộ collection trong một snapshot, ghi EJSON nén và mã hoá AES-256-GCM, kèm mã băm và danh mục media. Không gồm phiên, token dùng một lần và rate limit. **Không gồm byte media**: chúng ở Cloudinary.

Không đặt `BACKUP_PASSPHRASE` thì bản sao lưu ở dạng rõ và chứa dữ liệu cá nhân. CSV không phải sao lưu.

## Khôi phục

```bash
BACKUP_PASSPHRASE=… npm run restore -- --from backups/<thư mục> --to clientspace_restore
npm run spike:cloudinary -- --manifest backups/<thư mục>    # đối chiếu media thật
```

Lệnh từ chối ghi đè database đang dùng và database không rỗng. Sau khi nạp, nó kiểm 28 điều: số dòng, quan hệ, cùng workspace, tổng tiền, sổ gói, biên bản duyệt, bộ đếm dung lượng, danh mục media. Có dòng FAIL thì không chuyển.

Chuyển sang dữ liệu khôi phục: dừng app → đặt `MONGODB_DB_NAME` mới → `npm run db:migrate` → khởi động. Mọi người phải đăng nhập lại. Job đang chờ trong bản sao lưu sẽ chạy; cần thì huỷ ở `/admin/jobs` trước.

Diễn tập gần nhất: 01/12/2026 trên MongoDB 8 local, 29/29 (`tests/restore.test.ts` chạy ở mỗi lần test).

## Job

`npm run jobs:run` một lượt, `-- --watch` khi mở terminal. `/admin/jobs` xem job hỏng và replay (có nhật ký). Lease hết hạn thì job được nhận lại.

## Webhook

Xem lịch sử ở Cài đặt → Tích hợp. Replay bằng cách chạy lại job `webhook.deliver`. Bên nhận chống trùng theo `X-ClientSpace-Delivery`.

## Tạm ngưng

`/admin/workspaces`: tạm ngưng hoặc chặn tải lên, bắt buộc có lý do, ghi nhật ký. Không xoá dữ liệu.

## Sự cố

| Dấu hiệu | Làm gì |
|---|---|
| `/api/ready` 503 | MongoDB. Xem trạng thái Atlas, IP allowlist. App trả lỗi thật, không báo thành công giả |
| Cloudinary lỗi hoặc hết credit | Góp ý, duyệt, tiền vẫn chạy; tải tệp báo lỗi. Bật maintenance nếu kéo dài. Không bật overage |
| SMTP lỗi | Thông báo trong app vẫn có; email thử lại rồi vào dead-letter. Sửa cấu hình, `npm run mail:test`, replay |
| Nghi lộ `AUTH_SECRET` hoặc `JWT_SECRET` | Đổi ngay, **không** đặt khoá cũ vào `JWT_SECRET_PREVIOUS`: mọi phiên bị đăng xuất. Token email đang chờ cũng hết hiệu lực |
| Nghi lộ `ENCRYPTION_KEYS` | Thêm khoá mới lên đầu, yêu cầu tạo lại TOTP và webhook, rồi bỏ khoá cũ |
| Sai quyền lợi gói | `/admin/billing` → đối chiếu. Thiếu dòng sổ thì tự sửa; quyền không giải thích được thì chỉ báo |
| Lộ dữ liệu chéo studio | Tạm ngưng các workspace liên quan, giữ log và nhật ký, thông báo chủ dự án. Không xoá dấu vết |

## Phát hành và quay lại

1. Sao lưu. 2. `npm run db:migrate -- --dry-run`. 3. Deploy. 4. Smoke test.

Migration chỉ thêm thì code cũ vẫn chạy được, nên quay lại bằng cách deploy commit trước. Đã diễn tập ngày 02/12/2026: bản trước V2 chạy trên database đã nâng cấp V2, 44/44 E2E của bản đó đạt. Job do bản mới tạo mà bản cũ không biết sẽ nằm chờ (runner chỉ nhận loại job nó xử lý được), rồi chạy khi lên lại bản mới. Sau khi quay lên lại, mở Cài đặt → Nhật ký → “Đối chiếu nhật ký sự kiện” để kiểm bản đọc. Migration phá huỷ cần `--allow-destructive` và một bản sao lưu đã khôi phục thử. Đổi host: mang theo `backups/`, biến môi trường và cùng tài khoản Cloudinary; không có URL nào chứa tên host cũ trong dữ liệu.

## Định kỳ

Hằng ngày: `/admin` (đơn chờ, job hỏng). Hằng tuần: sao lưu, dung lượng, `npm audit`. Hằng tháng: diễn tập khôi phục: `BACKUP_PASSPHRASE=… npm run backup -- --out backups/<tên>` (đọc database trong `.env`), rồi khôi phục vào sandbox local `MONGODB_URI=<local> MONGODB_DB_NAME=<tên db nguồn> npm run restore -- --from backups/<tên> --to clientspace_restore_x --drop`. Xoá bản sao lưu và sandbox sau khi xong.
