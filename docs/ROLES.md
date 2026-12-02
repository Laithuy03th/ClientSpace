# Vai trò và việc mỗi vai trò làm được

Tài liệu cho người thử sản phẩm. Mật khẩu không nằm ở đây: `npm run db:rich` sinh một mật khẩu chung và ghi vào `.accounts.local.md` (không commit). Đổi hoặc xoá các tài khoản mẫu trước khi deploy. Sau đó `npm run db:v2` thêm câu chuyện chốt phạm vi và thay đổi, `npm run db:more` thêm mẫu, form brief, người chốt theo chủ đề, tiêu chuẩn thương hiệu, bằng chứng sửa, chiến dịch Tết Xanh, kịch bản chi phí, link cho nhà in, lời mời đang chờ, mã giảm giá và liên hệ từ trang giới thiệu. Hai lệnh này chỉ thêm, không đổi mật khẩu.

Quyền chi tiết từng mã: [PERMISSIONS.md](PERMISSIONS.md). Quyền luôn kiểm ở máy chủ; ẩn nút chỉ để gọn giao diện.

## Studio (vào `/w/moc-xanh`)

| Tài khoản mẫu | Vai trò | Làm được | Không làm được |
|---|---|---|---|
| chu@mocxanh.test | Chủ sở hữu (owner) | Mọi thứ trong studio: cài đặt, thương hiệu, gói ClientSpace, mời và đổi vai trò, mọi dự án, khách hàng, báo giá, yêu cầu thanh toán, đối soát tiền, đơn giá và lợi nhuận ước tính, báo cáo, tự động hoá, API key, nhật ký, xuất dữ liệu, chuyển quyền sở hữu, đóng workspace | Chốt thay khách (phạm vi, phương án, vấn đề, duyệt bản) |
| quantri@mocxanh.test | Quản trị (admin) | Cài đặt, mời và đổi vai trò, mọi dự án, khách hàng, lead, yêu cầu, duyệt giờ làm, báo cáo, mẫu, thương hiệu, tự động hoá, nhật ký | Tiền (báo giá, thu tiền, đơn giá, lợi nhuận), gói ClientSpace, API key, xuất dữ liệu, chuyển hoặc đóng workspace |
| quanly@mocxanh.test | Quản lý dự án (manager) | Tạo dự án; quản lý dự án được giao: việc, mốc, phiên bản, gửi duyệt, phạm vi, gom góp ý, chốt danh sách sửa, gói bàn giao; khách hàng, lead, yêu cầu; xem báo cáo | Dự án không được giao, tiền, cài đặt workspace |
| thietke@, dungphim@, laptrinh@mocxanh.test | Thành viên (member) | Trong dự án được giao: làm việc, tải phiên bản, góp ý nội bộ, khai đã sửa, ghi giờ | Tự xác nhận phần mình đã sửa, gửi phương án giá, xem tiền, dự án không được giao |
| ketoan@mocxanh.test | Vai trò tuỳ chỉnh “Kế toán” (nền thành viên) | Báo giá, yêu cầu thanh toán, đối soát tiền về, xem tài chính và báo cáo, duyệt giờ làm, quản lý khách hàng, xuất dữ liệu | Cài đặt workspace, mời người, đơn giá và lợi nhuận |
| chukhungtruc@mocxanh.test | Chủ studio thứ hai (`/w/khung-truc`) | Như chủ sở hữu, nhưng ở studio Khung Trúc | Thấy bất cứ gì của Mộc Xanh |

## Khách hàng (vào `/p/moc-xanh`)

Quyền gắn với từng người × từng dự án: xem, góp ý, duyệt; thanh toán là cờ riêng.

| Tài khoản mẫu | Quyền | Làm được |
|---|---|---|
| khach@mocxanh.test | Xem, góp ý, duyệt, thanh toán | Ghim góp ý trên ảnh/video, duyệt đúng phiên bản, chốt phạm vi và phương án có phí, chốt vấn đề, xác nhận từng mục đã sửa, nhận và xác nhận gói bàn giao, xem và báo đã trả yêu cầu thanh toán, quản lý tiêu chuẩn thương hiệu |
| gopy@mocxanh.test | Góp ý (duyệt ở Xe Đạp Xanh) | Góp ý, gửi ý kiến tham khảo khi có câu hỏi cần chốt; duyệt ở dự án được cấp |
| xem@mocxanh.test | Chỉ xem ở Rừng Mây; duyệt ở Gốm Thổ, Sông Mây | Xem bản đã gửi; ở dự án có quyền duyệt thì duyệt được |
| khach2@, khach3@mocxanh.test | Khách của các công ty khác | Chỉ thấy dự án của công ty mình |

Người được mời qua link khách mời (`/g/…`) chỉ thấy đúng một sản phẩm, góp ý được, không thấy tiền, tệp gốc hay phần chốt quyết định.

## Nền tảng (vào `/admin`)

| Tài khoản mẫu | Vai trò | Làm được |
|---|---|---|
| nentang@mocxanh.test | Quản trị nền tảng | Workspace, người dùng, gói và catalog giá, job, nhà cung cấp, hệ thống, nhật ký |
| taichinh@mocxanh.test | Tài chính nền tảng | Đơn đặt gói, đối soát chuyển khoản, sổ cái ClientSpace |
| hotro@mocxanh.test | Hỗ trợ | Phiếu hỗ trợ; xem workspace chỉ khi studio cho phép, có thời hạn và nhật ký |

## Đăng nhập

- Email và mật khẩu. Mọi ô mật khẩu có nút con mắt để hiện hoặc ẩn ký tự.
- Google: điền `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` trong `.env` (redirect URI `{APP_URL}/api/auth/google/callback`), khởi động lại. Khi chưa điền, nút Google vẫn hiện ở môi trường dev nhưng bị khoá và ghi rõ thiếu gì; ở production thì ẩn.
- Tài khoản Google trùng email với tài khoản có sẵn chỉ được nối khi Google xác nhận email đó.
