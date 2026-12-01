# PRD

Yêu cầu gốc: [ClientSpace_Master_Prompt_Claude.md](../ClientSpace_Master_Prompt_Claude.md), 266 ID. Tài liệu này tóm tắt để đọc nhanh, không thay thế bản gốc.

## Vấn đề

Studio nhỏ nhận góp ý qua chat, ảnh chụp màn hình và email. Không ai chắc đang nói về bản nào, vòng sửa nào đã tính, ai đã duyệt, và tệp gốc có nên gửi khi khách chưa trả tiền hay không.

## Người dùng

| Vai trò | Việc chính |
|---|---|
| Chủ studio | Thấy việc đang chờ ai, gói dịch vụ, tiền và quyền |
| Admin | Vận hành hằng ngày, không chuyển quyền sở hữu, không đóng studio |
| Quản lý dự án | Phạm vi, hạn, phiên bản, yêu cầu duyệt |
| Thành viên | Việc của mình, góp ý, giờ làm |
| Khách hàng | Xem, góp ý, duyệt, thanh toán. Bốn quyền tách rời nhau |
| Quản trị nền tảng | Đối soát gói ClientSpace, trạng thái dịch vụ. Không đọc nội dung riêng của studio |

Ngoài ra có khách mời góp ý qua link: chỉ xem và góp ý một sản phẩm.

## Luồng xuyên suốt

1. Studio đăng ký, xác minh email, tạo workspace, mời khách.
2. Khách gửi brief. Studio xác nhận phạm vi rồi chuyển thành dự án.
3. Studio tải phiên bản, gửi cho khách, yêu cầu duyệt đúng phiên bản.
4. Khách góp ý bằng ghim, vùng, nét vẽ, mốc hoặc đoạn video; rồi duyệt hoặc yêu cầu sửa.
5. Ngoài phạm vi thì studio gửi đề nghị phát sinh; chỉ mở việc sau khi khách chấp thuận.
6. Báo giá → thoả thuận → yêu cầu thanh toán → khách chuyển khoản → studio đối soát → tệp gốc mở khoá.
7. Chủ studio mua gói ClientSpace bằng chuyển khoản; quản trị nền tảng đối soát rồi kích hoạt.

## Ngoài phạm vi

Chữ ký số có chứng thực, hoá đơn điện tử, tự trừ tiền, cam kết uptime, DRM hoặc chống chụp màn hình.

## Giả định kinh doanh cần chủ dự án xác nhận

- Bốn gói Free, Solo, Studio, Agency và giá VND hiện tại là dữ liệu thử nghiệm.
- Một chủ sở hữu được dùng thử một lần. Nâng gói bắt đầu ngay, không tính bù ngày còn lại. Gia hạn nối tiếp ngày hết hạn. Quá hạn có 7 ngày ân hạn.
- Thời hạn lưu chứng từ, biên bản duyệt và media của studio đã đóng: chưa có quyết định, nên hệ thống không tự xoá các loại này.
