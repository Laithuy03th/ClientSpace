# Kiểm tra UI/UX

Cách kiểm: `node scripts/crawl.mjs` mở mọi màn hình theo từng vai trò ở 1440×900, 768×1024, 390×844; ghi lỗi console, HTTP 5xx, trang lỗi, tràn ngang, số `h1`, và chạy axe (WCAG 2.1 A/AA). Kết quả gần nhất ở [STATUS.md](STATUS.md). Ảnh chụp được xem bằng mắt cho các màn quan trọng.

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| Không tràn ngang ở 390, 768, 1440 | đạt | crawl |
| axe không lỗi, sáng, tối và tiếng Anh | đạt | crawl, `DARK=1`, `EN=1`, 381 lượt mỗi bản |
| Mỗi trang đúng một `h1` | đạt | crawl |
| Trạng thái loading, rỗng, lỗi, thành công, ngoại tuyến | đạt | `src/components/ui`, E2E T07 |
| Form giữ nội dung khi lỗi, focus vào ô lỗi | đạt | E2E business |
| Không chỉ dùng màu để phân biệt trạng thái | đạt | `Status` luôn có biểu tượng và chữ |
| Bàn phím trong phòng duyệt, ghim bằng số thay cho chuột | đạt | E2E keyboard |
| `prefers-reduced-motion` | đạt | token motion trong `globals.css` |
| Vùng chạm nút chính trên điện thoại ≥ 44 px | đạt | ảnh chụp 390 |
| Ghim đúng chỗ khi zoom, đổi cỡ, sang điện thoại | đạt | E2E T12 |
| Letterbox video không làm lệch nét vẽ | đạt | E2E VID |
| Theme không nháy khi tải lại | đạt | E2E branding |
| Màu thương hiệu nhạt bị từ chối (tương phản 4,5) | đạt | E2E branding |
| Lối tắt và trợ giúp phím | đạt | E2E keyboard |
| Trình đọc màn hình thật (NVDA, VoiceOver) | **chưa chạy** | — |
| Safari iOS và Android thật | **chưa chạy** | chỉ giả lập trong Edge |
| Người dùng thật thử nghiệm | **chưa chạy** | — |

## Lỗi tìm thấy khi soi và đã sửa

- Nút “Duyệt bản v2” bị cắt ở mép phải điện thoại.
- Menu cổng khách xuống dòng ở 1440; tên studio bị cắt.
- Thẻ khoản cần trả là một khối trống có biểu tượng; nay hiện số tiền.
- So sánh hai video làm sập trang.
- Tiêu đề trang quản trị tràn ngang ở 390.
- Ảnh trong phòng duyệt chờ script mới tải; nay preload cùng HTML.
- Form bấm trước khi trang nạp xong có thể đưa mật khẩu lên URL; nay luôn `method="post"`.

- Nút ngôn ngữ làm đầu trang công khai tràn ngang ở 390; nay nằm trong menu.

## Hiệu năng

Số đo và điều kiện: [COST_AND_LIMITS.md](COST_AND_LIMITS.md). Không có điểm Lighthouse vì chưa chạy Lighthouse.
