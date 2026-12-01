# Bảo mật

## Mô hình đe doạ ngắn

| Đe doạ | Kiểm soát | Bằng chứng |
|---|---|---|
| Đoán ID của studio khác | `workspaceId` lấy từ ngữ cảnh, 404 giống nhau | T01 |
| Khách đọc nội bộ | Lọc ở truy vấn, không lọc ở giao diện | T02, T13 |
| Trộm cookie phiên | HttpOnly, SameSite=Lax, `__Host-` và Secure khi HTTPS; JWE; thu hồi tức thì | `tests/auth.test.ts` |
| Sửa hoặc giả JWT | Mã hoá + ký, khoá thuật toán, kiểm issuer, audience, hạn, và phải có phiên sống | `tests/auth.test.ts` |
| Lộ database | `sid`, token, API key, mã khôi phục chỉ lưu băm; mật khẩu argon2id | `tests/auth.test.ts` |
| CSRF | Kiểm Origin cho mọi mutation, SameSite | `business.spec` |
| XSS | React escape, không render HTML thô, CSP nonce + strict-dynamic | `business.spec` |
| Chèn toán tử NoSQL | Zod, danh sách trường cho phép, bỏ khoá lạ | T24 |
| SSRF qua webhook | Phân giải DNS, chặn dải nội bộ ở cả URL và chuyển hướng; push chỉ tới dịch vụ đẩy đã biết | T23, COM-10 |
| Dò mật khẩu | 10 lần sai/15 phút mỗi email, 40 mỗi IP, lưu bền; thông báo không phân biệt email | SEC-15 |
| CSV formula | Thoát ký tự đầu ô | T24 |
| Lừa gắn tài khoản | Không tự nối theo email; nối cần đăng nhập và xác minh lại | AUTH-07 |

## Đăng ký, đăng nhập, JWT

- Đăng ký gửi thư xác minh; chưa xác minh thì không đăng nhập được. Email đã tồn tại cũng nhận câu trả lời giống hệt, chủ email nhận thư báo riêng.
- Mật khẩu từ 10 ký tự, chặn chuỗi dễ đoán, băm argon2id. Đặt lại mật khẩu đăng xuất mọi phiên.
- Cookie phiên là JWE `dir` + `A256GCM` chứa JWT `HS256`. Khoá ký và khoá mã hoá suy ra bằng HKDF với mục đích khác nhau từ `JWT_SECRET` (hoặc `AUTH_SECRET`).
- **Xoay khoá:** chuyển giá trị cũ sang `JWT_SECRET_PREVIOUS`, đặt `JWT_SECRET` mới, khởi động lại. Sau 30 ngày xoá khoá cũ. Muốn đăng xuất tất cả ngay: bỏ trống `JWT_SECRET_PREVIOUS`.
- Phiên sống 30 ngày, hết hạn nếu 14 ngày không dùng. Thao tác nhạy cảm cần xác minh trong 15 phút gần nhất.
- Form luôn dùng `method="post"` để mật khẩu không rơi vào URL nếu bấm trước khi trang nạp xong script.
- Google: PKCE S256, state, nonce, cookie luồng ký và dùng một lần. Email chưa được Google xác minh bị từ chối. Google không hỗ trợ ép nhập lại mật khẩu, nên xác minh lại bằng Google chỉ chứng minh còn phiên Google; tài khoản nên bật MFA.

## Email SMTP

Cổng 587 bắt buộc STARTTLS, 465 dùng TLS ngay; ngoài môi trường local, máy chủ không có TLS bị từ chối **trước khi** gửi mật khẩu. `SMTP_PASS` không vào log, không vào database. Địa chỉ bị trả về 5.1.x tự vào danh sách chặn. “Đã gửi” chỉ nghĩa là máy chủ nhận thư. Thư không bao giờ chứa link tệp riêng tư.

## Media

- Cloudinary dùng `authenticated`. URL delivery có chữ ký **không có hạn**, nên không bao giờ tới trình duyệt: ảnh xem trước được proxy, tệp gốc dùng `private_download_url` có hạn.
- Đã kiểm chứng trên tài khoản dev thật ngày 01/12/2026 bằng `npm run spike:cloudinary`. Chạy lại khi đổi tài khoản hoặc folder mode; phải qua hết trước khi nhận tệp của khách.
- Khi còn khoá thanh toán: ảnh có dấu mờ đóng ở server. Video là giới hạn đã biết: người xem được video thì ghi lại được; trên Cloudinary bản phát là 720p.
- Thu hồi quyền chặn lượt đọc kế tiếp. Phần đã tải hoặc đang trong bộ đệm thì không lấy lại được. Không cam kết DRM.
- Ảnh logo, avatar là public có chủ đích. Mọi thứ khác là riêng tư.
- PDF/ZIP mặc định tắt, không có quét virus.

## Push và AI

Push không chứa tên, tiêu đề hay số tiền. AI tắt mặc định; nội dung gửi đi chỉ là thứ người gọi được đọc, không có tool, kết quả luôn là bản nháp.

## Ngoại lệ đã biết

- Token lịch ICS cá nhân lưu dạng rõ để hiện lại link cho chủ nhân; chỉ đọc lịch, đổi được bất cứ lúc nào.
- CSP cho phép style inline (Tailwind và biến màu thương hiệu).
- Rate limit theo IP dựa vào `x-forwarded-for`; chỉ đúng sau proxy tin cậy.
- Nhật ký là chỉ-thêm ở mức ứng dụng; người có quyền database vẫn sửa được.

## Kiểm tra

`npm run check:secrets` quét repo, lịch sử git, bundle trình duyệt và log. `npm run check:licenses`, `npm audit`.
