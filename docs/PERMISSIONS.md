# Quyền

Quyền hiệu lực = vai trò mặc định + quyền cấp riêng + vai trò tuỳ chỉnh, rồi giao với gói dịch vụ, trạng thái workspace và quyền dự án. Vai trò ở workspace A không có nghĩa ở workspace B.

## Quyền cấp workspace

<!-- gen:roles -->
| Quyền | Nghĩa | Owner | Admin | Manager | Member | Cấp riêng được |
|---|---|---|---|---|---|---|
| `workspace.manage` | Sửa cài đặt workspace | có | có | — | — | có |
| `workspace.transfer` | Chuyển quyền sở hữu | có | — | — | — | không, chỉ owner |
| `workspace.close` | Đóng workspace | có | — | — | — | không, chỉ owner |
| `billing.manage` | Quản lý gói ClientSpace | có | — | — | — | có |
| `member.invite` | Mời thành viên | có | có | — | — | có |
| `member.role` | Đổi vai trò thành viên | có | có | — | — | có |
| `project.create` | Tạo dự án | có | có | có | — | có |
| `project.readAll` | Xem mọi dự án | có | có | — | — | có |
| `project.manageAll` | Quản lý mọi dự án | có | có | — | — | có |
| `client.manage` | Quản lý khách hàng | có | có | có | — | có |
| `client.notes` | Xem ghi chú nội bộ về khách | có | có | có | — | có |
| `request.manage` | Xử lý yêu cầu | có | có | có | — | có |
| `lead.manage` | Quản lý lead | có | có | có | — | có |
| `finance.read` | Xem tài chính studio | có | — | — | — | có |
| `finance.write` | Lập báo giá, yêu cầu thanh toán | có | — | — | — | có |
| `finance.verify` | Đối soát tiền về | có | — | — | — | có |
| `rate.read` | Xem và đặt đơn giá giờ | có | — | — | — | có |
| `margin.read` | Xem lợi nhuận ước tính | có | — | — | — | có |
| `time.approve` | Duyệt giờ làm | có | có | — | — | có |
| `report.read` | Xem báo cáo | có | có | có | — | có |
| `template.manage` | Quản lý mẫu và dịch vụ | có | có | — | — | có |
| `branding.manage` | Sửa thương hiệu cổng khách | có | có | — | — | có |
| `automation.manage` | Quản lý tự động hoá | có | có | — | — | có |
| `api.manage` | Quản lý API key và webhook | có | — | — | — | có |
| `audit.read` | Xem nhật ký | có | có | — | — | có |
| `export.run` | Xuất dữ liệu | có | — | — | — | có |
<!-- /gen:roles -->

Không ai cấp được quyền mình không có. Owner là duy nhất; chuyển quyền cần người nhận là thành viên và tự chấp thuận.

## Quyền cấp dự án

| Ai | Quyền |
|---|---|
| Có `project.manageAll`, hoặc là quản lý của dự án | manage |
| Được gán `manager` (trừ vai trò member → contribute) | manage |
| Được gán `contributor` | contribute |
| Được gán `viewer`, hoặc có `project.readAll`, hoặc dự án mở cho cả workspace và chính sách cho phép | view |
| Khác | Không thấy: 404, không phải 403 |

## Phía khách hàng

Quyền gắn với từng cặp liên hệ × dự án: `view`, `comment`, `approve`. Quyền thanh toán (`billing`) và quyền mời đồng nghiệp (`canInvite`) là cờ riêng trên liên hệ. Có quyền tiền không kéo theo quyền duyệt, và ngược lại.

| Hành động | Xem | Góp ý | Duyệt | Thanh toán |
|---|---|---|---|---|
| Xem bản đã gửi, mốc, tệp được chia sẻ | có | có | có | theo dự án |
| Góp ý, trả lời, mở lại góp ý của mình | — | có | có | — |
| Duyệt hoặc yêu cầu sửa khi được chỉ định | — | — | có | — |
| Xem và báo đã trả yêu cầu thanh toán, chấp thuận báo giá | — | — | — | có |
| Tải tệp gốc | khi không bị khoá thanh toán và đã duyệt | | | |
| Góp ý nội bộ, đơn giá, lợi nhuận, ghi chú về khách | không bao giờ | | | |

## Khách mời qua link

Chỉ một sản phẩm: xem, và góp ý nếu được bật. Không tiền, không duyệt, không tệp gốc. Hết hạn hoặc thu hồi là mất ngay.

## Nền tảng

`admin`, `finance`, `support` gán bằng `npm run admin:grant`, không có giao diện tự nâng quyền. `finance` đối soát gói; `support` xử lý hỗ trợ; chỉ `admin` tạm ngưng workspace, đổi cờ tính năng, xem nhật ký. Hỗ trợ chỉ xem được một workspace khi chủ workspace cấp phép có thời hạn; mỗi lượt xem đều ghi nhật ký và hiện dải thông báo.

Bằng chứng: `tests/tenancy.test.ts`, `tests/money.test.ts` (T18), `tests/p1.test.ts`, `tests/e2e/extras.spec.ts`.
