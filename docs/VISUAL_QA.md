# Visual QA (DXM-08)

Chạy ngày 02/12/2026 trên server production local với dữ liệu seed mới (`bash scripts/e2e-up.sh --no-build`).

| Lượt | Phạm vi | Kết quả |
|---|---|---|
| `node scripts/crawl.mjs` | 432 lượt xem: khách vãng lai, studio (chủ), khách hàng, thành viên, quản trị nền tảng; mỗi trang ở 1440×900, 768×1024, 390×844 | 0 lỗi console/HTTP, không tràn ngang, đúng một `h1`, axe WCAG 2.1 AA 0 vi phạm |
| `DARK=1` | như trên, chế độ tối | 0 lỗi, axe 0 |
| `EN=1` | như trên, giao diện tiếng Anh | 0 lỗi, axe 0 |
| E2E `decisions.spec.ts` | luồng W1 trên điện thoại 390×844 có cảm ứng, W2 bằng bàn phím, W3 tải tệp và xác nhận | 6/6 |

Dữ liệu khó có trong seed: tên dự án và tệp dài, nhiều góp ý trên một bản, phiên bản cũ, người chỉ có quyền xem, trang không tồn tại. Chưa có trong crawl: phương án hết hạn, mất mạng giữa chừng.

Ảnh chụp của lượt gần nhất nằm ở `artifacts/shots/` (không commit). Chưa thử: Safari iOS, Android thật, trình đọc màn hình, mạng chậm thật.
