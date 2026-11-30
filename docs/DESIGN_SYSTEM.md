# Design system — “Bàn duyệt”

## 1. Hai hướng đã cân nhắc

| | A. **Bàn duyệt** (proof table) | B. **Xưởng in** (print room) |
|---|---|---|
| Ý tưởng | Phòng xem mẫu: nền xám trung tính để mắt không lệch màu, artwork là thứ duy nhất có màu, bút chì mỡ cam đỏ đánh dấu chỗ cần sửa | Dấu cắt, ô màu CMYK, lưới in, chữ lớn kiểu poster |
| Hợp với ai | Designer, dựng phim, khách cuối không chuyên | Studio in ấn, branding thiên về giấy |
| Điểm mạnh | Xám trung tính là chuẩn nghề khi soi màu; màu chỉ mang nghĩa công việc nên khách đọc được ngay | Rất có cá tính ở trang giới thiệu |
| Điểm yếu | Cần kỷ luật để không nhạt | Trang trí nhiều sẽ tranh chỗ với artwork của studio |

**Chọn A.** Khách hàng mục tiêu phải nhìn vào sản phẩm của studio chứ không phải nhìn vào công cụ. Nền trung tính có lý do chức năng, và một dấu cam đỏ duy nhất trả lời câu “tôi cần làm gì tiếp theo”.

## 2. Luật màu (quan trọng nhất)

Màu không trang trí. Mỗi màu có đúng một nghĩa, luôn đi kèm icon hoặc chữ:

| Token | Sáng | Tối | Nghĩa | Tương phản đo được |
|---|---|---|---|---|
| `ink` | `#17181a` | `#f1f2f3` | Chữ, nút chính | 17,8:1 trên trắng |
| `mark` | `#c8380f` | `#ff7a52` | **Cần bạn chú ý**: ghim góp ý, việc chờ, vị trí thương hiệu | 5,2:1 |
| `ok` | `#0f7048` | `#56c792` | Đã duyệt, đã thanh toán, đã xử lý | 6,1:1 |
| `inner` | `#6a3fc4` | `#b49bf5` | **Chỉ nội bộ thấy** | 6,7:1 |
| `warn` | `#855300` | `#f0b75a` | Sắp hạn, sắp hết quota | 5,8:1 trên nền nhạt |
| `bad` | `#b01e4a` | `#ff7d9f` | Lỗi, từ chối, quá hạn, thao tác phá huỷ | 6,7:1 |
| `info` | `#1c5fb8` | `#7fb2f5` | Thông tin trung tính, đang xử lý | 5,4:1 trên nền nhạt |

Nền: `canvas #f1f2f3` → `surface #ffffff` → `sunken #e7e9ea`; tối: `#131415` → `#1b1d1f` → `#0d0e0f`. Không dùng gradient, không dùng bóng màu. Phòng review mặc định nền `#2b2d2f`, người xem đổi được sang xám sáng hoặc trắng vì cùng một artwork nhìn khác trên nền khác.

Cam đỏ và đỏ lỗi khác nhau ở: sắc (cam ↔ hồng thẫm), icon (bút/ghim ↔ tam giác) và chữ.

## 3. Chữ

| Vai trò | Font | Dùng ở |
|---|---|---|
| Hiển thị | Bricolage Grotesque Variable (OFL) | Tiêu đề trang, số lớn |
| Nội dung | Be Vietnam Pro 400/500/600/700 (OFL) | Mọi chữ còn lại; dấu tiếng Việt được vẽ riêng |
| Số liệu | JetBrains Mono Variable (OFL) | Timecode, mã đơn, số tiền trong bảng (`tabular-nums`) |

Cỡ: 12 · 13 · 14 (nền ứng dụng) · 16 (nền cổng khách và trang giới thiệu) · 18 · 22 · 28 · 36 · 52 · 72. Dòng 1,5 cho nội dung, 1,12 cho tiêu đề. Đoạn văn tối đa 68ch. Font tự host qua npm, không gọi Google.

## 4. Không gian

Bước 4px. Bo góc: `6` control, `10` thẻ, `14` hộp thoại, tròn cho ghim và avatar. Bóng chỉ dùng cho lớp nổi (menu, dialog, toast). Thẻ nằm trên nền dùng viền 1px `line`.
Chiều rộng: studio tối đa 1360, cổng khách 1080, bài đọc 720. Điểm gãy: 640 / 768 / 1024 / 1280.

## 5. Chuyển động

Một giải pháp: CSS transition/keyframes trên token; `motion` chỉ dùng cho danh sách đổi chỗ và reveal ở landing.

| Token | Giá trị | Dùng cho |
|---|---|---|
| `--t-press` | 90ms | Nhấn nút |
| `--t-fast` | 140ms | Hover, tab, focus |
| `--t-base` | 200ms | Menu, dialog, drawer |
| `--t-slow` | 320ms | Reveal, xác nhận duyệt |
| `--ease-out` | `cubic-bezier(.2,.8,.2,1)` | Xuất hiện |
| `--ease-in` | `cubic-bezier(.4,0,1,1)` | Biến mất |
| `--shift` | 6px | Khoảng dịch mặc định |

Luật: chỉ animate `transform` và `opacity`; không trì hoãn thao tác; artwork và video không bao giờ tự dịch chuyển trừ khi người xem chọn một góp ý. `prefers-reduced-motion` đưa mọi thời lượng về ~0 và tắt reveal.

## 6. Thành phần

Nguồn: `src/components/ui/*`. Primitive hành vi từ Radix (MIT), icon Lucide (ISC), class Tailwind 4 trên token.

| Nhóm | Thành phần | Trạng thái có sẵn |
|---|---|---|
| Hành động | `Button` (primary, mark, ok, soft, ghost, danger), `IconButton`, `ActionButton` | hover, focus, active, disabled, pending, lỗi qua toast |
| Biểu mẫu | `Field`, `Input`, `Textarea`, `Select`, `Checkbox`, `Switch`, `Radio` | label, trợ giúp, lỗi `aria-describedby`, disabled |
| Hiển thị | `Badge`, `Card`, `Stat`, `Progress`, `Avatar`, `Tabs`, `Tooltip`, `Table` (bảng → thẻ ở mobile) | |
| Lớp nổi | `Dialog`, `Drawer`, `Menu`, `Toast`, `CommandK` | giữ focus, Esc, khoá cuộn |
| Phản hồi | `Skeleton`, `Empty`, `ErrorState`, `QuotaState`, `DeniedState` | |

## 7. Câu chữ

Gọi đúng việc người dùng làm: “Gửi cho khách”, “Yêu cầu duyệt”, “Duyệt bản v2”. Nút và toast dùng cùng động từ. Lỗi nói điều đã xảy ra và cách xử lý, không xin lỗi. Khách không phải biết “workspace”, “entitlement”, “provider”.

## 8. Biểu đồ và minh hoạ

Cột và đường một màu `ink`, mốc nhấn `mark`; luôn có bảng số bên dưới. Ảnh minh hoạ là giao diện thật và artwork tổng hợp tự vẽ trong `seed-assets/`, không dùng ảnh stock hay logo thương hiệu có thật.
