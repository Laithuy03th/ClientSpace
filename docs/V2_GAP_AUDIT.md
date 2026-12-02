# Audit V2 (01–02/12/2026)

Đặc tả: `ClientSpace_Master_Prompt_Claude_V2.md`, 362 ID (266 gốc giữ nguyên + 96 mới trong 12 nhóm). Ma trận đọc thẳng tệp V2: `npm run check:matrix` báo lỗi nếu thiếu ID, thiếu `extends`/wave, hoặc dẫn chứng không còn trong tệp test.

## Trạng thái lúc bắt đầu V2

Phần gốc chạy: 244 verified / 6 implemented_unverified / 16 blocked_external. Chưa có thực thể yêu cầu, phạm vi, phương án, quyết định, bằng chứng sửa, gói bàn giao, tiêu chuẩn thương hiệu hay nhật ký sự kiện. Các luồng gần nhất đã có và được tái dùng: change request (APR-09), báo giá/yêu cầu thanh toán (QUO/INV), chu kỳ duyệt và biên bản (APR), góp ý có vị trí (IMG/VID), job queue (AUT), quyền dự án (TEN).

## Đã làm theo wave

| Wave | Nội dung | Kiểm chứng |
|---|---|---|
| W1 | Yêu cầu → phạm vi khách chốt → thay đổi với 3 phương án → khách chốt trên điện thoại → phạm vi r2, change request, yêu cầu thanh toán nháp, việc, QĐ | `tests/v2-scope.test.ts`, E2E `decisions.spec.ts` bài W1 |
| W2 | Gom góp ý trái nhau, người chốt theo chủ đề, câu hỏi A/B, danh sách giao làm, ma trận sửa có khoanh vùng, khách xác nhận từng mục | `tests/v2-decisions.test.ts`, E2E bài W2 |
| W3 | Kịch bản khoảng thấp–cao, gói bàn giao có điều kiện, biên nhận ba mức, manifest có digest | `tests/v2-decisions.test.ts`, E2E bài W3 |
| W4 | Chiến dịch nhiều ô, thành phần chung, tiêu chuẩn thương hiệu, ảnh hưởng khi đổi | `tests/v2-campaign.test.ts` |
| W5 | Gợi ý AI có nguồn (tắt mặc định), chạy thử giao việc, số liệu có định nghĩa, demo có chuỗi quyết định | `tests/v2-assist.test.ts`, `tests/v2-more.test.ts` |

## Lỗi tìm ra khi audit và đã sửa

- Đầu ra mới trong phương án mượn mã của đầu ra cũ, nên “thêm” hiện thành “đổi tên” (`withKeys`).
- Khách mời qua link đọc được câu hỏi cần chốt (`loadIssue`); nay trả `NOT_FOUND` như gói bàn giao.
- Áp dụng chạy thử giao việc nhận cả người ngoài studio; nay kiểm thành viên và báo cho người được giao.
- Chạy thử không tính việc đã nhận trong cùng tuần; nay cộng vào.
- Bảng điều hành bỏ sót phạm vi đang chờ khách.
- Chân trang cổng khách không nằm cuối trang khi nội dung ngắn.

## Chưa xong (xem FEATURE_MATRIX)

- DGR-07, CNS-03, MEM-08: kiểm với máy chủ giả; cần `ANTHROPIC_API_KEY` để chạy thật.
- EXP-05: catalog có phiên bản; điều khoản và giá pilot do chủ dự án quyết.
- Kiểm chứng thị trường (phần 27.3): cần studio thật, không thể làm thay.
