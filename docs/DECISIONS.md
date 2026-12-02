# Quyết định (ADR ngắn)

| # | Quyết định | Vì sao | Đổi khi nào |
|---|---|---|---|
| 1 | Một ứng dụng Next.js cho cả UI và API, một tiến trình | Ràng buộc stack và host miễn phí | Khi cần worker riêng cho video |
| 2 | Phiên là JWT mã hoá (JWE A256GCM bọc JWS HS256) **và** có bản ghi phiên trong MongoDB | Chủ dự án yêu cầu JWT mã hoá (01/12/2026); AUTH-02 yêu cầu thu hồi tức thì, JWT thuần không làm được | Khi cần nhiều dịch vụ cùng đọc phiên |
| 3 | Thư viện chuẩn: `jose`, `openid-client`, argon2, `otpauth`; không tự viết mật mã | Giảm rủi ro | — |
| 4 | Email qua SMTP là mặc định khi vận hành; Resend là tuỳ chọn | Chủ dự án yêu cầu SMTP; không khoá vào một nhà cung cấp | — |
| 5 | Server Actions + Zod phía server, không dùng React Hook Form | Một nguồn kiểm tra duy nhất; form giữ nội dung khi lỗi | Form rất dài, nhiều bước |
| 6 | Cloudinary `authenticated`; preview được proxy, tệp gốc dùng URL có hạn | URL delivery có chữ ký không hết hạn | Sau khi spike bằng tài khoản thật |
| 7 | Video khi khoá thanh toán vẫn xem được (720p) | Không thể vừa cho góp ý vừa chống ghi lại | Khi có watermark video ở provider |
| 8 | Polling 8 giây và 30 giây thay cho WebSocket | Host ngủ và ít kết nối | Khi có host luôn thức |
| 9 | Job trong MongoDB, lease, sweep theo giờ | Không phụ thuộc tiến trình thức | Khi lượng job vượt 100 thao tác/giây |
| 10 | Nâng gói bắt đầu ngay, không tính bù; gia hạn nối tiếp; ân hạn 7 ngày | Quy tắc thủ công rõ ràng, không ngầm prorate | Khi có cổng thanh toán hỗ trợ |
| 11 | Credit trừ lúc studio nhận việc, không phải lúc khách gửi | Khách không mất credit cho việc bị từ chối | — |
| 12 | Im lặng không bao giờ là duyệt; cờ `silentApproval` có trong dữ liệu nhưng không được dùng | APR-11 | Chủ dự án yêu cầu bằng văn bản |
| 13 | Dịch kiểu gettext, chuỗi tiếng Việt là khoá | Không hardcode rải rác, thiếu thì rơi về tiếng Việt | — |
| 14 | Không tự chọn ngôn ngữ theo trình duyệt; có nút đổi | Phần lớn người dùng Việt dùng trình duyệt tiếng Anh | Khi có số liệu |
| 15 | Đăng nhập chỉ đếm lần sai vào giới hạn | Người dùng thật không bị khoá vì đăng nhập nhiều thiết bị | — |
| 16 | `web-push` chỉ gửi tới dịch vụ đẩy đã biết, nội dung chung chung | SSRF và màn hình khoá | — |
| 17 | AI qua SDK Anthropic chính thức, không tool, đầu ra có schema, trần chi phí giữ chỗ trước | AIX-05, AIX-07 | — |
| 18 | Sao lưu logic không gồm phiên và token | Bản sao lưu bị lộ không mở được cửa | — |
| 19 | Trực tiếp bằng SSE chỉ mang tín hiệu, dự phòng bằng hỏi lại định kỳ | Không cần dịch vụ ngoài; không có đường rò nội dung thứ hai | Nhiều instance: cần pub/sub |
| 20 | Link lịch suy ra bằng HMAC thay vì lưu | Vẫn hiện lại được mà database không chứa link | — |
| 21 | Gỡ lời theo chuẩn OpenAI audio transcriptions | Chủ dự án chọn dịch vụ hoặc tự chạy, không khoá vào một hãng | — |
| 22 | Từ điển tiếng Anh nằm ở server, chỉ gửi cho người đọc tiếng Anh | Người dùng tiếng Việt không tải thêm | — |
| 23 | Bài viết và điều khoản chỉ tiếng Việt, ghi rõ trên trang | Dịch văn bản pháp lý cần người có chuyên môn | Khi chủ dự án có bản dịch |
| 24 | Màu chủ đạo xanh lá thay cho indigo/teal gợi ý ở V2 | Chủ dự án yêu cầu trực tiếp; kiểm tương phản bằng axe ở cả hai chế độ | Khi chủ dự án đổi ý |
| 25 | Hiệu ứng nhiều nhưng tắt được: nút “Tắt hiệu ứng” và prefers-reduced-motion | Chủ dự án muốn nhiều hiệu ứng; V2 26.3 yêu cầu có ngân sách và đường lui | — |
| 26 | Lớp quyết định V2 là collection mới cạnh dữ liệu cũ, không viết lại luồng duyệt | Giữ phần đang chạy; migration 0004 chỉ thêm | — |
| 27 | Nhật ký sự kiện ghi cùng giao dịch, bản đọc dựng lại được, không event sourcing toàn bộ | GOV-01/04 vừa đủ, không thêm hạ tầng | Khi cần đồng bộ ra ngoài |
| 28 | Hạn mức media tính trên cả tài khoản Cloudinary, đọc mỗi giờ | Tài khoản có thể dùng chung với sản phẩm khác (V232) | — |
| 29 | Nút Google hiện nhưng khoá ở dev khi chưa có khoá, ẩn ở production | Chủ dự án muốn thấy nút; không để nút chết ở môi trường thật | — |

## Hướng thiết kế

Đã xét hai hướng. **“Bàn duyệt”** (chọn): nền xám trung tính như bàn soi bản in, màu son chỉ dành cho thứ đang cần chú ý, tím cho nội bộ, xanh cho đã duyệt; hình dạng ghim lặp lại ở logo, huy hiệu, dấu trên ảnh. **“Xưởng in”** (bỏ): dấu cắt, ô màu CMYK, chữ lớn kiểu poster; cá tính ở trang giới thiệu nhưng trang trí tranh chỗ với tác phẩm. Chi tiết: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
