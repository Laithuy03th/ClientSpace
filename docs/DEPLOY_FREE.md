# Deploy bản demo miễn phí

**Chưa chạy bước nào. Chủ dự án yêu cầu chưa deploy.** Tài liệu này để dùng khi có quyết định.

## 0. Trước khi bắt đầu

- [ ] Đọc lại hạn mức và điều khoản thương mại của từng provider ([COST_AND_LIMITS.md](COST_AND_LIMITS.md)).
- [ ] Tất cả kiểm tra trong [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) mục “Trước demo” đã đạt.
- [ ] Bí mật tạo mới cho production, không dùng lại của máy dev.

## 1. MongoDB Atlas

1. Tạo cluster Free, vùng gần host.
2. Tạo user chỉ có `readWrite` trên một database.
3. Network access: IP của host. Gói free của Render không có IP ra cố định, nên thường phải mở `0.0.0.0/0`; khi đó mật khẩu dài ngẫu nhiên là bắt buộc.
4. Ghi `MONGODB_URI`, `MONGODB_DB_NAME`.

## 2. Cloudinary

1. Tạo tài khoản, ghi cloud name, API key, API secret.
2. Điền vào `.env` trên máy mình cùng `CLOUDINARY_FOLDER` (dev: `clientspace/dev`) và `CLOUDINARY_FOLDER_MODE` (khớp Settings → Upload → Folder mode), chạy `npm run spike:cloudinary`. Spike so folder mode với tài khoản và xác nhận tệp nằm đúng thư mục. Đạt hết thì đặt `MEDIA_PROVIDER=cloudinary`.
3. Có dòng FAIL thì **dừng**: chưa bật tải tệp của khách.
4. Ghi ngày và kết quả vào COST_AND_LIMITS.md.

## 3. Google OAuth

1. Google Cloud Console → OAuth consent screen: External, phạm vi `openid email profile`.
2. Credentials → OAuth client ID → Web application.
3. Authorized redirect URI: `https://<tên miền>/api/auth/google/callback` (thêm `http://localhost:3000/api/auth/google/callback` nếu thử ở máy).
4. Điền `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

## 4. SMTP

1. Có tên miền: thêm SPF, DKIM, DMARC của nhà cung cấp. Dùng Gmail để thử: bật xác minh hai bước rồi tạo mật khẩu ứng dụng; `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `EMAIL_FROM` trùng `SMTP_USER`.
2. `npm run mail:test -- <địa chỉ của bạn>` và xem thư có vào hộp chính không.

## 5. GitLab

1. Tạo project riêng tư, push mã nguồn. Không push `.env`.
2. Xem pipeline: check, secrets, integration, build. Không cần biến bí mật nào.

## 6. Render

1. New → Blueprint, chọn repo, `render.yaml`.
2. Điền các biến `sync: false`. `APP_URL` là `https://…onrender.com` do Render cấp. Thêm `AUTH_PASSWORD_ENABLED=true`, `EMAIL_PROVIDER=smtp` và `SMTP_*` nếu dùng.
3. Build chạy `npm ci --include=dev && npm run build && npm run db:migrate`. `BUILD_SKIP_TYPECHECK=1` bỏ kiểm kiểu lúc build vì CI đã chạy trên cùng commit; chỉ deploy commit có pipeline xanh. Build ở máy dev dùng tới 2,8 GB RAM, nên nếu host build trong 512 MB thì sẽ hỏng: khi đó build trong CI rồi deploy artifact hoặc image, đừng tự nâng gói.
4. Health check `/api/health`. Ứng dụng nghe ở `0.0.0.0:$PORT`.
5. Tạo quản trị nền tảng: chạy ở máy mình với `MONGODB_URI` production: `npm run admin:grant -- <email> admin`. Người đó phải đăng ký và xác minh email trước.

## 7. Job

Ứng dụng không cần chạy nền. Gọi `POST /api/jobs/run` với `Authorization: Bearer $JOBS_RUNNER_SECRET` từ một cron có sẵn, hoặc `npm run jobs:run` khi cần. Đừng dùng cron để giữ host luôn thức nếu trái điều khoản.

## 8. Smoke test sau deploy (OPS-11)

Ghi ngày và kết quả thật vào STATUS.md.

- [ ] Đăng ký → nhận thư → xác minh → đăng nhập; đăng nhập Google
- [ ] Hai studio, dán URL của nhau: 404
- [ ] Tải ảnh, mở URL media ở cửa sổ ẩn danh: bị chặn
- [ ] Khách góp ý trên điện thoại, duyệt, xem biên bản
- [ ] Đặt gói, đối soát bằng tài khoản quản trị (không dùng tiền thật)
- [ ] `/api/ready` trả 200, log không có bí mật

## Vercel

Bản đang chạy của chủ dự án ở Vercel. Gói Hobby không dành cho mục đích thương mại: đủ để thử và demo, cần gói trả phí hoặc host khác trước khi bán thật (chủ dự án quyết, không tự nâng gói).

1. **Vùng chạy hàm phải cạnh database.** `vercel.json` đặt `"regions": ["hkg1"]` vì cluster Atlas đang ở AWS Hong Kong (ap-east-1). Mặc định Vercel chạy ở Mỹ (iad1): mỗi truy vấn đi qua Thái Bình Dương khoảng 200 ms và một trang có hàng chục truy vấn, nên trang mất 3 đến 12 giây. Đổi vùng Atlas thì đổi `regions` theo (Singapore: `sin1`). Kiểm: header `X-Vercel-Id` của một trang có dạng `hkg1::hkg1::…`.
2. **Biến môi trường** (Settings → Environment Variables, môi trường Production): như `.env.example`. `APP_URL` là địa chỉ thật, ví dụ `https://client-space-nine.vercel.app`, không có `/` ở cuối. Đổi biến xong phải Redeploy.
3. **Job.** Vercel không giữ tiến trình chạy nền. Trên Vercel ứng dụng tự chạy hàng đợi sau khi trả lời (`after()`): ngay khi có việc mới, và vài phút một lần khi có người dùng mở trang. `vercel.json` thêm một cron mỗi ngày gọi `GET /api/jobs/run`; cron chỉ chạy khi có biến `CRON_SECRET` (chuỗi ngẫu nhiên, ít nhất 16 ký tự). `JOBS_INLINE=false` tắt cách tự chạy nếu đã có worker riêng. Theo dõi ở `/admin/jobs`.
4. **Google.** Trong Google Cloud Console thêm redirect URI `https://<địa chỉ Vercel>/api/auth/google/callback` và JavaScript origin `https://<địa chỉ Vercel>`, giữ cả URI localhost nếu còn thử ở máy.
5. **Email.** Chưa cấu hình thì không đăng ký bằng mật khẩu, không quên mật khẩu, không gửi thư mời hay nhắc việc (link mời phải gửi tay). Cấu hình như mục 4 (SMTP) rồi Redeploy.
6. **Media.** Ảnh và video đi qua `/api/media/…` để kiểm quyền mỗi lần xem; hàm trả về dạng luồng nên không vướng giới hạn 4,5 MB của thân phản hồi. Logo, avatar và ảnh showcase công khai được CDN của Vercel giữ (1 giờ và 2 phút), ảnh riêng tư thì không.
7. **Đo lại sau mỗi lần deploy:** `BASE=https://… PASS=<mật khẩu chung> node --env-file=.env scripts/live-audit.mjs` mở từng màn hình theo từng vai trò (chỉ đọc) và in TTFB, LCP, lỗi. `MONGODB_URI` trong `.env` phải là database của bản deploy.
