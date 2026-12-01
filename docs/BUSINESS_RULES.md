# Quy tắc nghiệp vụ

## Trạng thái

| Đối tượng | Chuyển trạng thái |
|---|---|
| Yêu cầu | nháp → đã gửi → (cần bổ sung ↔ đã gửi) → đã nhận → đang làm → đã giao → đóng; từ chối là điểm cuối |
| Dự án | lên kế hoạch → đang làm ↔ chờ khách ↔ tạm dừng → hoàn thành → lưu trữ; không quay ngược về kế hoạch |
| Sản phẩm | nháp → đang chờ duyệt → cần sửa hoặc đã duyệt; mở lại tạo vòng mới |
| Vòng duyệt | đang chờ → đã duyệt, cần sửa, hoặc thu hồi. Mỗi sản phẩm tối đa một vòng đang mở |
| Báo giá | nháp → đã gửi → chấp thuận, từ chối, hoặc bị thay thế |
| Yêu cầu thanh toán | nháp → đã phát hành → trả một phần → đã trả; quá hạn là trạng thái suy ra; huỷ chỉ khi chưa có tiền |
| Gói | miễn phí, dùng thử → đang dùng → ân hạn 7 ngày → hết hạn |

## Duyệt

1. Một quyết định gắn với đúng vòng, đúng phiên bản và đúng người. Có phiên bản mới thì quyết định trên bản cũ bị từ chối với `VERSION_SUPERSEDED`.
2. Chính sách `any`, `all`, `named` được chốt khi gửi yêu cầu, không đổi giữa chừng.
3. Chỉ người được chỉ định và đang có quyền duyệt mới quyết định được. Studio không duyệt thay khách. Im lặng không bao giờ là duyệt.
4. Ảnh chụp gồm người, phiên bản, mã băm tệp, thời điểm, phiên bản điều khoản và số góp ý còn mở. Không sửa lại được; mở lại chỉ tạo vòng mới.
5. Đây là xác nhận nghiệp vụ, không phải chữ ký số.

## Vòng sửa

Một vòng được tính khi vòng duyệt kết thúc bằng “yêu cầu sửa”. Bấm hai lần, gửi lại, trả lời hay tải lại trang không tăng số. Hết vòng chỉ cảnh báo; phần thêm đi qua đề nghị phát sinh.

## Phát sinh

Khách chấp thuận (người phụ trách thanh toán nếu có tiền, người duyệt nếu không) thì hệ thống tạo đúng một lần: mốc mới, vòng sửa thêm và một yêu cầu thanh toán **nháp**. Chính sách `on_payment` giữ phần việc khoá cho tới khi tiền được đối soát.

## Tiền của studio

- Thứ tự tính: từng dòng làm tròn → giảm giá → thuế, làm tròn nửa lên. Các đợt chia theo phần vạn và luôn cộng lại đúng tổng.
- Khách “báo đã chuyển” không đổi số dư. Chỉ đối soát với số tiền thật mới ghi nhận.
- Một mã giao dịch ngân hàng dùng một lần. Không phân bổ quá số tiền nhận, không hoàn quá số đã nhận, kể cả khi thao tác cùng lúc.
- Khoản đã nhận không bị sửa hay xoá; điều chỉnh bằng bút toán đảo, bắt buộc có lý do, lưu người yêu cầu và người xác nhận (có thể là cùng một người).
- Khoá bàn giao: tệp gốc chỉ mở khi sản phẩm đã duyệt và mọi khoản bắt buộc của dự án đã đủ. Hoàn tiền thì khoá lại.

## Gói ClientSpace

- Đơn hàng chụp lại gói, giá và giới hạn lúc tạo. Đổi bảng giá không đổi đơn cũ.
- Quản trị xác nhận khi số tiền, loại tiền, mã tham chiếu khớp. Lặp lại không kích hoạt hai lần; hỏng giữa chừng được `reconcile` sửa.
- Nâng gói bắt đầu ngay, trả đủ giá gói mới, không tính bù. Gia hạn nối tiếp. Hạ gói có hiệu lực cuối kỳ.
- Vượt hạn mức sau khi hạ: dữ liệu giữ nguyên, vẫn xem và xuất được, chỉ chặn tạo mới.
- Không tự trừ tiền.

## Hạn mức

Chỗ ngồi tính cả lời mời còn hạn. Dung lượng giữ chỗ trước khi tải, quyết toán theo byte thật. Mọi bộ đếm cập nhật có điều kiện và có job đếm lại.

## Trang giới thiệu

Khách quyết định cho trưng bày từng sản phẩm đã duyệt và có nêu tên hay không; rút lại có hiệu lực ngay. Nhận xét chỉ hiện khi khách đồng ý trong khảo sát. Lời hỏi gửi từ trang thành một lead, không tự tạo dự án.

## Gợi ý “Nên làm tiếp”

Tính từ dữ liệu trong phạm vi người xem, luôn kèm lý do và số liệu, không tự hành động. Gợi ý về tiền chỉ hiện cho người được xem tài chính.

## Dời hạn trên dòng thời gian

Kiểm phiên bản bản ghi trước khi lưu. Việc phụ thuộc chỉ được báo, không tự dời.

## Lưu trữ sau khi đóng studio

`RETENTION_CLOSED_MEDIA_DAYS` mặc định 0 (tắt). Khi bật: xoá tệp của studio đã đóng quá hạn, trừ tệp có quyết định duyệt và chứng từ thanh toán. Biên bản, sổ tiền và nhật ký không bị xoá.

## Credit và retainer

Credit trừ khi studio **nhận** yêu cầu, hoàn lại khi từ chối, không bao giờ âm, dùng phần hết hạn sớm trước. Retainer chuyển kỳ đúng một lần, chỉ mang sang tối đa `rolloverCap`.

## Hiển thị

Nội dung nội bộ, đơn giá, lợi nhuận và ghi chú không có mặt trong dữ liệu gửi cho khách: không payload, không số đếm, không thông báo, không email, không tìm kiếm, không export. Email ẩn thương hiệu ClientSpace theo gói tại thời điểm gửi.
