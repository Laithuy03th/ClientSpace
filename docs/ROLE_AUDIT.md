# Audit theo vai trò trên bản Vercel

Ngày 03/12/2026. Bản chạy thật: https://client-space-nine.vercel.app (Vercel Hobby, database Atlas `clientspace_dev` ở Hong Kong, Cloudinary thật). Dữ liệu là dữ liệu mẫu của `db:rich`, `db:v2`, `db:more`.

## Cách kiểm

`scripts/live-audit.mjs` đăng nhập lần lượt bằng từng tài khoản mẫu, mở mọi màn hình của vai trò đó (chỉ GET, không bấm nút ghi dữ liệu) và ghi mã trả về, TTFB, LCP, lỗi console, lỗi 5xx, chữ "không tìm thấy" và tràn ngang. Số liệu thô: `artifacts/live-before.json`, `artifacts/live-after.json`.

## Kết quả trước khi sửa

- Chức năng: khoảng 125 màn hình của 8 nhóm (khách vãng lai, chủ studio, quản lý, thiết kế, kế toán, khách, khách chỉ xem, quản trị nền tảng): 0 lỗi, 0 trang 5xx, 0 tràn ngang. Chỉ `/w/moc-xanh/ask` trả 404, đúng thiết kế khi chưa bật AI.
- Tốc độ: chậm. LCP của màn hình studio 3 đến 12 giây, cổng khách 6,5 đến 11 giây, showcase 9 giây, quản trị nền tảng 1 đến 2,4 giây. TTFB chỉ khoảng 35 ms vì trang trả khung trước, phần dữ liệu đến sau.
- Nguyên nhân chính: hàm của Vercel chạy ở Mỹ (iad1) còn Atlas ở Hong Kong. Mỗi truy vấn mất khoảng 200 ms và nhiều trang gọi hàng chục truy vấn nối tiếp.
- Hàng đợi job chưa từng chạy: trên Vercel không có tiến trình nền, nên 179 job (tự động hoá, nhắc duyệt, quá hạn duyệt, sổ sự kiện) nằm chờ. Nhắc việc, hoá đơn định kỳ, báo cáo định kỳ, dọn demo hết hạn và đọc hạn mức Cloudinary đều chưa chạy.

## Đã sửa trong lượt này

| Việc | Tác dụng |
|---|---|
| `vercel.json`: `regions: ["hkg1"]` | Hàm chạy cạnh database, mỗi truy vấn còn vài ms |
| Chạy job ngay sau khi trả lời (`after()`), định kỳ khi có người mở trang, cron hằng ngày `/api/jobs/run` | Hàng đợi tự chạy trên Vercel. Có test `tests/jobs-inline.test.ts` |
| 31 chỗ truy vấn nối tiếp chuyển sang song song (layout gốc, tổng quan, cổng khách, tab dự án, hoá đơn, admin…) | Ít vòng chờ database hơn |
| Skeleton tải ở mọi cấp con (danh sách → chi tiết, dự án → tab, cài đặt, admin) | Bấm là thấy khung trang ngay |
| Thanh tiến trình mảnh màu lá ở mép trên khi chuyển trang | Mạng chậm không còn trông như bấm không ăn |
| 14 link nội bộ từ `<a>` sang `Link` | Chuyển trang không tải lại toàn bộ |
| Logo, avatar, ảnh showcase công khai được CDN giữ (1 giờ, 2 phút) | Ảnh công khai không phải qua hàm mỗi lần |
| Kênh trực tiếp của phòng duyệt tự đóng sau 55 giây trên Vercel để trình duyệt nối lại | Không bị Vercel cắt ở giới hạn 60 giây và ghi lỗi; vòng hỏi lại 8 giây vẫn phủ khi ping không tới được instance khác |
| Kết nối MongoDB kiểu serverless (`attachDatabasePool`, đóng kết nối rảnh sau 10 giây) | Không rò kết nối khi Vercel tạm dừng hàm |

## Từng vai trò

"Thiếu" dưới đây là thiếu trên bản Vercel hiện tại. Phần lớn do chưa cấu hình dịch vụ ngoài, không phải do thiếu code.

| Vai trò | Chạy tốt | Thiếu trên bản Vercel | Nên làm |
|---|---|---|---|
| Chủ studio, quản trị | Mọi màn hình studio, cài đặt, đội, vai trò, thương hiệu, gói, tự động hoá, dữ liệu, nhật ký | Thư mời và thư nhắc (email chưa cấu hình, link mời phải gửi tay); trợ lý AI; thanh toán online | Cấu hình SMTP; thêm khoá Anthropic khi muốn dùng AI |
| Quản lý dự án | Dự án, việc, mốc, phiên bản, gửi duyệt, phạm vi, quyết định, bàn giao, yêu cầu, báo cáo | Nhắc khách quá hạn duyệt chỉ hiện trong app, không có thư | Như trên |
| Thành viên (thiết kế, dựng phim) | Việc của tôi, tải phiên bản, góp ý nội bộ, ghi giờ, lịch | Thông báo đẩy (cần khoá VAPID) | Tạo khoá VAPID và đặt vào biến môi trường |
| Kế toán (vai trò tuỳ chỉnh) | Báo giá, yêu cầu thanh toán, đối soát chuyển khoản, báo cáo, xuất dữ liệu | Cổng thanh toán online (chưa có merchant account) | Giữ chuyển khoản và đối soát tay đến khi có hợp đồng cổng thanh toán |
| Khách (duyệt, thanh toán) | Việc cần làm, duyệt đúng phiên bản, ghim góp ý, chốt phạm vi và phương án có phí, xác nhận đã sửa, nhận bàn giao, hoá đơn | Không nhận thư khi có bản mới chờ duyệt, phải tự vào cổng; ký số báo giá | Cấu hình SMTP là việc quan trọng nhất cho khách |
| Khách chỉ xem | Xem bản đã gửi, xác minh bản sửa | Như khách | Như khách |
| Khách mời qua link | Một sản phẩm, góp ý | Link có xác minh email không dùng được khi chưa có email | Như khách |
| Quản trị nền tảng, tài chính, hỗ trợ | Workspace, người dùng, gói, job, nhà cung cấp, hệ thống, hỗ trợ, nhật ký | Trang job trước đây luôn có hàng chờ vì không có runner (đã sửa) | Xem `/admin/jobs` sau deploy để chắc hàng chờ đã xuống |

## Việc của chủ dự án, theo thứ tự

1. Vercel → Settings → Environment Variables: thêm `CRON_SECRET` (chuỗi ngẫu nhiên ≥ 16 ký tự), Redeploy.
2. Google: đã xong. Ngày 03/12 Google nhận redirect URI `https://client-space-nine.vercel.app/api/auth/google/callback` và chuyển tới trang chọn tài khoản. Còn bước bấm đăng nhập bằng tài khoản thật trên trình duyệt.
3. Email: Gmail với mật khẩu ứng dụng (`EMAIL_PROVIDER=smtp`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` trùng `SMTP_USER`) hoặc Resend kèm tên miền. Thử bằng `npm run mail:test -- <email của bạn>`.
4. Bản chạy thật đang dùng database mẫu: mọi tài khoản mẫu dùng chung một mật khẩu. Trước khi mời người thật, đổi mật khẩu hoặc xoá các tài khoản `@mocxanh.test`, nhất là `nentang@mocxanh.test` (quản trị nền tảng).
5. Repo GitHub đang công khai. Không có bí mật trong lịch sử (đã quét), nhưng mọi người đọc được mã nguồn.
6. Khi muốn dùng AI: `ANTHROPIC_API_KEY`, `AI_MONTHLY_CAP_CENTS` > 0, chỉ gói Agency có tính năng AI.
7. Gói Hobby của Vercel không dùng cho mục đích thương mại: đủ để thử và demo, cần đổi gói hoặc host trước khi bán thật.
