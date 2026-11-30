# Luồng UX

## 1. Câu hỏi mỗi màn hình phải trả lời

| Người | Màn hình | Câu hỏi | Hành động chính |
|---|---|---|---|
| Chủ studio | Dashboard | Việc nào đang chờ ai? | Mở mục đầu danh sách “Cần bạn xử lý” |
| Thành viên | Việc của tôi | Hôm nay làm gì? | Đổi trạng thái việc |
| Người làm | Phòng review (studio) | Khách nói gì ở chỗ nào? | Đánh dấu đã xử lý / tạo việc / tải bản mới |
| Khách duyệt | Trang chủ cổng | Tôi cần làm gì tiếp theo? | Một nút lớn cho việc gấp nhất |
| Khách duyệt | Phòng review (khách) | Đây có phải bản mới nhất? Tôi đang duyệt cái gì? | Góp ý hoặc Duyệt bản vN |
| Kế toán phía khách | Thanh toán | Còn bao nhiêu, chuyển vào đâu? | Sao chép thông tin, báo đã chuyển |
| Platform admin | Đối soát | Khoản nào khớp, khoản nào rủi ro? | Xác nhận có đối chiếu |

## 2. Cổng khách: 4 mục, không hơn

`Cần bạn` · `Dự án` · `Tệp` · `Thanh toán` (chỉ người có quyền thanh toán) và nút `Gửi yêu cầu`. Trên điện thoại là thanh dưới cùng, vùng chạm ≥ 48px. Trang chủ mở bằng **một** thẻ việc gấp nhất có ảnh xem trước, sau đó mới tới danh sách.

## 3. Phòng review

```
desktop ≥1024                              mobile
┌ v2 ▾  Tên sản phẩm      [So sánh] [Duyệt]┐  ┌ ‹ Tên · v2 ▾         ⋯ ┐
├──────────────────────────────┬───────────┤  │                        │
│                              │ Góp ý (4) │  │     artwork / video    │
│      artwork / video         │  #1 …     │  │   chạm để đặt ghim     │
│                              │  #2 …     │  ├────────────────────────┤
│  toolbar nổi: tay·ghim·khung │           │  │ ▔ Góp ý 4   (kéo lên)  │
├──────────────────────────────┴───────────┤  ├────────────────────────┤
│ timeline video + marker                  │  │ [Góp ý]   [Duyệt v2]   │
└──────────────────────────────────────────┘  └────────────────────────┘
```

Quy tắc:
1. Vị trí lưu theo 0..1 của artwork, không theo màn hình. Zoom, xoay máy, letterbox không làm lệch.
2. Chọn góp ý → canvas pan đến ghim (200ms) hoặc video seek đúng thời điểm và dừng. Chọn ghim → panel cuộn tới thread.
3. Bàn phím: `C` thêm góp ý, `J/K` góp ý kế/trước, `Space` phát, `←/→` 5s, `,` `.` một khung (xấp xỉ 1/30s), `+ - 0` zoom, `Esc` huỷ. Phím tắt tắt khi đang gõ. Không cần chuột: ô “đặt ghim bằng số” cho phép nhập % ngang/dọc.
4. Bản nháp góp ý lưu `sessionStorage` theo version nên mất mạng hay URL hết hạn không làm mất chữ.
5. Xem bản cũ: dải cảnh báo cố định “Bạn đang xem v1, bản mới nhất là v2” và nút Duyệt bị khoá.
6. Duyệt luôn là hai bước: nút → hộp thoại nêu **tên, số bản, ảnh thu nhỏ, điều khoản** + ô xác nhận. Nút cuối ghi rõ “Duyệt bản v2”.
7. Thread nội bộ có dải tím và biểu tượng khoá; ô soạn đổi nền tím khi chọn “Nội bộ” để không gửi nhầm.
8. Có bản mới khi đang mở: polling 8 giây hiện thông báo, không tự chuyển trang.

## 4. Trạng thái bắt buộc

| Trạng thái | Cách thể hiện |
|---|---|
| Tải lần đầu | Skeleton đúng hình dạng nội dung; canvas giữ tỉ lệ ảnh nên không nhảy |
| Trống lần đầu | Câu nói việc cần làm + một nút |
| Trống do lọc | “Không có mục nào khớp” + nút bỏ lọc |
| Không có quyền | Không nói tài nguyên có tồn tại hay không |
| Hết quota / gói | Nói giới hạn, số đã dùng, ai nâng được; không khoá đọc |
| Provider lỗi | Nói dữ liệu vẫn an toàn, nút thử lại, mã yêu cầu |
| Mất mạng | Dải “Đang ngoại tuyến”, giữ bản nháp |
| Mutation | Nút có pending, khoá bấm lại; lạc quan thì hoàn lại khi lỗi |

## 5. Luồng chính

1. **Onboarding**: Đăng nhập → tạo workspace → checklist (khách → dự án → sản phẩm → tải bản → gửi khách → nhận góp ý → được duyệt). Checklist lấy từ dữ liệu thật và ẩn được.
2. **Khách nhận lời mời**: mở link → thấy studio nào mời, email nào → đăng nhập đúng email → vào thẳng việc cần làm.
3. **Vòng sửa**: yêu cầu duyệt → cần sửa (đếm 1 vòng) → tải v2 kèm danh sách góp ý đã xử lý → gửi → duyệt → biên bản.
4. **Phát sinh**: hết vòng sửa → cảnh báo → change request → người có quyền tiền chấp thuận → mở việc.
5. **Thanh toán & bàn giao**: yêu cầu thanh toán → khách báo chuyển → studio đối soát → mở tệp gốc.

## 6. Checklist UI/UX từng màn hình

Trạng thái kiểm tra thật nằm ở `docs/UI_CHECKLIST.md`.
